package app

import (
	"ai-forum/internal/domain"
	"context"
	"slices"
	"time"
)

func (o *Orchestrator) prepareQaItem(sessionID string, item domain.QaBoardItem, now string) domain.QaBoardItem {
	if item.ID == "" {
		item.ID = o.nextID("qa")
	}
	item.SessionID = sessionID
	item.SchemaVersion = domain.SchemaVersion
	if item.Status == "" {
		item.Status = domain.QaStatusOpen
	}
	if item.CreatedAt == "" {
		item.CreatedAt = now
	}
	item.UpdatedAt = now
	item.RecalculatePriority()
	return item
}

func (o *Orchestrator) mutateQaItem(ctx context.Context, sessionID, qaItemID string, mutate func(*domain.QaBoardItem) error) (domain.QaBoardItem, error) {
	if err := o.ensureStore(); err != nil {
		return domain.QaBoardItem{}, err
	}
	rt := o.runtimeFor(sessionID)
	rt.qaMu.Lock()
	defer rt.qaMu.Unlock()

	item, err := o.store.GetQaItem(ctx, sessionID, qaItemID)
	if err != nil {
		return domain.QaBoardItem{}, err
	}
	if err := mutate(&item); err != nil {
		return domain.QaBoardItem{}, err
	}
	if err := o.store.SaveQaItems(ctx, item); err != nil {
		return domain.QaBoardItem{}, err
	}
	o.publish(sessionID, domain.WsQaUpdate, 0, item)
	return item, nil
}

func (o *Orchestrator) publishQaItem(ctx context.Context, sessionID, qaItemID string) (domain.QaBoardItem, error) {
	item, err := o.store.GetQaItem(ctx, sessionID, qaItemID)
	if err == nil {
		o.publish(sessionID, domain.WsQaUpdate, 0, item)
	}
	return item, err
}

// seatAudience adds the scripted questions a forum does not have yet, so it can be repeated safely.
func (o *Orchestrator) seatAudience(ctx context.Context, session domain.ForumSession) error {
	if o.audience == nil || session.Engine.Hosted() {
		return nil
	}
	rt := o.runtimeFor(session.ID)
	rt.qaMu.Lock()
	defer rt.qaMu.Unlock()

	existing, err := o.store.LoadSessionSnapshot(ctx, session.ID)
	if err != nil {
		return err
	}
	seen := make(map[string]bool, len(existing.QaItems))
	for _, it := range existing.QaItems {
		seen[it.Prompt] = true
	}
	nowStr := time.Now().UTC().Format(time.RFC3339Nano)
	items := []domain.QaBoardItem{}
	for _, item := range o.audience.Questions(session.Topic) {
		if seen[item.Prompt] {
			continue
		}
		seen[item.Prompt] = true
		// Every forum gets the same template, so each needs its own ids.
		item.ID = ""
		item.Contributions = slices.Clone(item.Contributions)
		for k := range item.Contributions {
			item.Contributions[k].ID = o.nextID("contrib")
		}
		prepared := o.prepareQaItem(session.ID, item, nowStr)
		if err := prepared.Validate(); err != nil {
			return err
		}
		items = append(items, prepared)
	}
	if len(items) == 0 {
		return nil
	}
	if err := o.store.SaveQaItems(ctx, items...); err != nil {
		return err
	}
	for _, it := range items {
		o.publish(session.ID, domain.WsQaUpdate, 0, it)
	}
	return nil
}

// SubmitQaItem creates and persists a new Q&A board item.
func (o *Orchestrator) SubmitQaItem(ctx context.Context, sessionID string, item domain.QaBoardItem) (domain.QaBoardItem, error) {
	if err := o.ensureStore(); err != nil {
		return domain.QaBoardItem{}, err
	}
	prepared := o.prepareQaItem(sessionID, item, time.Now().UTC().Format(time.RFC3339Nano))
	if err := prepared.Validate(); err != nil {
		return domain.QaBoardItem{}, err
	}
	rt := o.runtimeFor(sessionID)
	rt.qaMu.Lock()
	defer rt.qaMu.Unlock()
	if err := o.store.SaveQaItems(ctx, prepared); err != nil {
		return domain.QaBoardItem{}, err
	}
	o.publish(sessionID, domain.WsQaUpdate, 0, prepared)
	return prepared, nil
}

// AddQaContribution appends an audience experience/alternative/convention/belief/heuristic to a Q&A item.
func (o *Orchestrator) AddQaContribution(ctx context.Context, sessionID, qaItemID string, contrib domain.AudienceContribution) (domain.QaBoardItem, error) {
	if err := o.ensureStore(); err != nil {
		return domain.QaBoardItem{}, err
	}
	if contrib.ID == "" {
		contrib.ID = o.nextID("contrib")
	}
	if contrib.CreatedAt == "" {
		contrib.CreatedAt = time.Now().UTC().Format(time.RFC3339Nano)
	}
	rt := o.runtimeFor(sessionID)
	rt.qaMu.Lock()
	defer rt.qaMu.Unlock()
	if err := o.store.AddQaContribution(ctx, sessionID, qaItemID, contrib); err != nil {
		return domain.QaBoardItem{}, err
	}
	return o.publishQaItem(ctx, sessionID, qaItemID)
}

// UpvoteQaItem records a vote on a Q&A item and returns the updated item.
func (o *Orchestrator) UpvoteQaItem(ctx context.Context, sessionID, qaItemID, voterID string, delta int) (domain.QaBoardItem, error) {
	if err := o.ensureStore(); err != nil {
		return domain.QaBoardItem{}, err
	}
	rec := domain.QaUpvoteRecord{
		ID:        o.nextID("vote"),
		SessionID: sessionID,
		QaItemID:  qaItemID,
		VoterID:   voterID,
		Delta:     delta,
		CreatedAt: time.Now().UTC(),
	}
	rt := o.runtimeFor(sessionID)
	rt.qaMu.Lock()
	defer rt.qaMu.Unlock()
	if _, err := o.store.RecordQaUpvote(ctx, rec); err != nil {
		return domain.QaBoardItem{}, err
	}
	return o.publishQaItem(ctx, sessionID, qaItemID)
}

// MergeQaItems folds sourceID into targetID atomically without losing contributions or upvotes (FORUM-002).
func (o *Orchestrator) MergeQaItems(ctx context.Context, sessionID, targetID, sourceID string) (domain.QaBoardItem, error) {
	if err := o.ensureStore(); err != nil {
		return domain.QaBoardItem{}, err
	}
	rt := o.runtimeFor(sessionID)
	rt.qaMu.Lock()
	defer rt.qaMu.Unlock()

	target, err := o.store.GetQaItem(ctx, sessionID, targetID)
	if err != nil {
		return domain.QaBoardItem{}, err
	}
	source, err := o.store.GetQaItem(ctx, sessionID, sourceID)
	if err != nil {
		return domain.QaBoardItem{}, err
	}
	if err := target.Absorb(&source, time.Now().UTC().Format(time.RFC3339Nano)); err != nil {
		return domain.QaBoardItem{}, err
	}
	if err := o.store.SaveQaItems(ctx, target, source); err != nil {
		return domain.QaBoardItem{}, err
	}
	o.publish(sessionID, domain.WsQaUpdate, 0, target)
	o.publish(sessionID, domain.WsQaUpdate, 0, source)
	return target, nil
}

// DeferQaItem marks a Q&A item as deferred.
func (o *Orchestrator) DeferQaItem(ctx context.Context, sessionID, qaItemID string) (domain.QaBoardItem, error) {
	return o.mutateQaItem(ctx, sessionID, qaItemID, func(item *domain.QaBoardItem) error {
		item.Status = domain.QaStatusDeferred
		item.UpdatedAt = time.Now().UTC().Format(time.RFC3339Nano)
		return nil
	})
}

// AnswerQaItem attaches a HigherOrderAnswer to a Q&A item and marks it answered.
func (o *Orchestrator) AnswerQaItem(ctx context.Context, sessionID, qaItemID string, ans domain.HigherOrderAnswer) (domain.QaBoardItem, error) {
	return o.mutateQaItem(ctx, sessionID, qaItemID, func(item *domain.QaBoardItem) error {
		return attachAnswer(item, ans)
	})
}

func attachAnswer(item *domain.QaBoardItem, ans domain.HigherOrderAnswer) error {
	if ans.AnsweredAt == "" {
		ans.AnsweredAt = time.Now().UTC().Format(time.RFC3339Nano)
	}
	if err := item.AttachHigherOrderAnswer(ans); err != nil {
		return err
	}
	item.Status = domain.QaStatusAnswered
	item.UpdatedAt = ans.AnsweredAt
	item.RecalculatePriority()
	return nil
}
