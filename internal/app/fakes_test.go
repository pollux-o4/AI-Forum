package app

import (
	"ai-forum/internal/domain"
	"context"
	"sync"
)

type memStore struct {
	mu          sync.Mutex
	sessions    map[string]domain.ForumSession
	frames      map[string]domain.DiscussionFrame
	summaries   map[string][]domain.IssueSummary
	events      map[string][]domain.StageEvent
	qaItems     map[string][]domain.QaBoardItem
	proceedings map[string]domain.ForumProceedings
}

func newMemStore() *memStore {
	return &memStore{
		sessions:    make(map[string]domain.ForumSession),
		frames:      make(map[string]domain.DiscussionFrame),
		summaries:   make(map[string][]domain.IssueSummary),
		events:      make(map[string][]domain.StageEvent),
		qaItems:     make(map[string][]domain.QaBoardItem),
		proceedings: make(map[string]domain.ForumProceedings),
	}
}

func (m *memStore) SaveSession(_ context.Context, s domain.ForumSession) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.sessions[s.ID] = s
	return nil
}

func (m *memStore) GetSession(_ context.Context, id string) (domain.ForumSession, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	s, ok := m.sessions[id]
	if !ok {
		return domain.ForumSession{}, domain.ErrNotFound
	}
	return s, nil
}

func (m *memStore) SessionSpaces(_ context.Context, ownerID string) ([]domain.Space, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]domain.Space, 0, len(m.sessions))
	for _, s := range m.sessions {
		if s.OwnerID != ownerID {
			continue
		}
		out = append(out, domain.Space{
			Kind:   domain.SpaceForum,
			ID:     s.ID,
			Title:  s.Topic,
			At:     s.UpdatedAt,
			Status: s.Status,
			Stage:  s.CurrentStage,
			Venue:  s.VenueTheme,
		})
	}
	return out, nil
}

func (m *memStore) DeleteSession(_ context.Context, id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.sessions[id]; !ok {
		return domain.ErrNotFound
	}
	delete(m.sessions, id)
	delete(m.frames, id)
	delete(m.summaries, id)
	delete(m.events, id)
	delete(m.qaItems, id)
	delete(m.proceedings, id)
	return nil
}

func (m *memStore) SaveDiscussionFrame(_ context.Context, f domain.DiscussionFrame) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.frames[f.SessionID] = f
	return nil
}

func (m *memStore) SaveIssueSummary(_ context.Context, s domain.IssueSummary) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.summaries[s.SessionID] = append(m.summaries[s.SessionID], s)
	return nil
}

func (m *memStore) AppendStageEvent(_ context.Context, e domain.StageEvent) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.events[e.SessionID] = append(m.events[e.SessionID], e)
	return nil
}

func (m *memStore) ListStageEvents(_ context.Context, sessionID string, afterSeq int64) ([]domain.StageEvent, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.StageEvent
	for _, e := range m.events[sessionID] {
		if e.Seq > afterSeq {
			out = append(out, e)
		}
	}
	return out, nil
}

func (m *memStore) SaveQaItems(_ context.Context, items ...domain.QaBoardItem) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, item := range items {
		list := m.qaItems[item.SessionID]
		replaced := false
		for i := range list {
			if list[i].ID == item.ID {
				list[i] = item
				replaced = true
				break
			}
		}
		if !replaced {
			list = append(list, item)
		}
		m.qaItems[item.SessionID] = list
	}
	return nil
}

func (m *memStore) GetQaItem(_ context.Context, sessionID, qaItemID string) (domain.QaBoardItem, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, item := range m.qaItems[sessionID] {
		if item.ID == qaItemID {
			cp := item
			cp.Contributions = append([]domain.AudienceContribution(nil), item.Contributions...)
			cp.MergedFrom = append([]string(nil), item.MergedFrom...)
			return cp, nil
		}
	}
	return domain.QaBoardItem{}, domain.ErrNotFound
}

func (m *memStore) AddQaContribution(_ context.Context, sessionID, qaItemID string, c domain.AudienceContribution) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	items := m.qaItems[sessionID]
	for i := range items {
		if items[i].ID == qaItemID {
			if err := items[i].AddContribution(c); err != nil {
				return err
			}
			items[i].RecalculatePriority()
			return nil
		}
	}
	return domain.ErrNotFound
}

func (m *memStore) RecordQaUpvote(_ context.Context, rec domain.QaUpvoteRecord) (int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	items := m.qaItems[rec.SessionID]
	for i := range items {
		if items[i].ID == rec.QaItemID {
			if err := items[i].ApplyUpvote(rec.Delta); err != nil {
				return 0, err
			}
			items[i].RecalculatePriority()
			return items[i].Upvotes, nil
		}
	}
	return 0, domain.ErrNotFound
}

func (m *memStore) SaveProceedings(_ context.Context, p domain.ForumProceedings) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.proceedings[p.SessionID] = p
	return nil
}

func (m *memStore) LoadSessionSnapshot(_ context.Context, sessionID string) (domain.SessionSnapshot, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	s, ok := m.sessions[sessionID]
	if !ok {
		return domain.SessionSnapshot{}, domain.ErrNotFound
	}
	snap := domain.SessionSnapshot{
		Session:        s,
		IssueSummaries: append([]domain.IssueSummary(nil), m.summaries[sessionID]...),
		StageEvents:    append([]domain.StageEvent(nil), m.events[sessionID]...),
		QaItems:        append([]domain.QaBoardItem(nil), m.qaItems[sessionID]...),
	}
	if f, ok := m.frames[sessionID]; ok {
		cp := f
		snap.Frame = &cp
	}
	if p, ok := m.proceedings[sessionID]; ok {
		cp := p
		snap.Proceedings = &cp
	}
	return snap, nil
}

type recordingBroadcaster struct {
	mu   sync.Mutex
	msgs []domain.WsMessage
}

func (b *recordingBroadcaster) Publish(_ string, payload any) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if m, ok := payload.(domain.WsMessage); ok {
		b.msgs = append(b.msgs, m)
	}
}

func (b *recordingBroadcaster) qaUpdates() []domain.QaBoardItem {
	b.mu.Lock()
	defer b.mu.Unlock()
	var out []domain.QaBoardItem
	for _, m := range b.msgs {
		if item, ok := m.Payload.(domain.QaBoardItem); ok && m.Type == domain.WsQaUpdate {
			out = append(out, item)
		}
	}
	return out
}

type recordingDriver struct {
	mu       sync.Mutex
	requests []domain.TurnContext
	fn       func(req domain.TurnContext) (domain.SpeechTurn, error)
}

func (d *recordingDriver) GenerateTurn(_ context.Context, req domain.TurnContext) (domain.SpeechTurn, error) {
	d.mu.Lock()
	d.requests = append(d.requests, req)
	fn := d.fn
	d.mu.Unlock()
	if fn != nil {
		return fn(req)
	}
	return domain.SpeechTurn{
		SpeakerID:  req.Speaker.ID,
		Act:        domain.ActClaim,
		Summary:    req.Speaker.Name + " summary",
		Body:       req.Speaker.Name + " body",
		TokenCount: 120,
		Evidence:   []domain.Evidence{{ID: "ev-" + req.Speaker.ID, Summary: "data point"}},
		NewIssues:  []domain.Issue{{ID: "iss-" + req.Speaker.ID, Title: req.Speaker.Subtopic, Description: "issue", RaisedBy: req.Speaker.ID}},
	}, nil
}

func testParticipants() []domain.Participant {
	return []domain.Participant{
		{
			ID:       "p-a",
			Name:     "Architect A",
			Role:     domain.RolePresenter,
			Subtopic: "Reliability",
			Perspective: domain.Perspective{
				Domain:           "systems",
				Lens:             "reliability",
				Stance:           "cautious",
				ProvocationLevel: 40,
			},
		},
		{
			ID:       "p-b",
			Name:     "Product B",
			Role:     domain.RolePresenter,
			Subtopic: "Velocity",
			Perspective: domain.Perspective{
				Domain:           "product",
				Lens:             "speed",
				Stance:           "aggressive",
				ProvocationLevel: 60,
			},
		},
	}
}

type blockingDriver struct {
	entered chan struct{}
	release chan struct{}
	once    sync.Once
}

func newBlockingDriver() *blockingDriver {
	return &blockingDriver{
		entered: make(chan struct{}),
		release: make(chan struct{}),
	}
}

func (d *blockingDriver) GenerateTurn(ctx context.Context, req domain.TurnContext) (domain.SpeechTurn, error) {
	d.once.Do(func() { close(d.entered) })
	select {
	case <-d.release:
	case <-ctx.Done():
		return domain.SpeechTurn{}, ctx.Err()
	}
	return domain.SpeechTurn{
		SpeakerID: req.Speaker.ID,
		Act:       domain.ActFrame,
		Summary:   "ok",
		Body:      "ok body",
	}, nil
}
