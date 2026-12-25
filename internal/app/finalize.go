package app

import (
	"context"
	"strings"
	"time"

	"ai-forum/internal/domain"
)

const maxKeyEvidence = 12

func (o *Orchestrator) finalizeSession(ctx context.Context, snap domain.SessionSnapshot) (domain.SessionSnapshot, error) {
	session := snap.Session
	now := time.Now().UTC()
	frame := domain.DiscussionFrame{
		ID:            o.nextID("frame"),
		SessionID:     session.ID,
		SchemaVersion: domain.SchemaVersion,
		FramedBy:      domain.FrameByModeratorAI,
		CoreQuestions: []string{session.Topic},
		CreatedAt:     now,
	}
	if snap.Frame != nil {
		frame = *snap.Frame
	}
	topQA := domain.PrioritizeQaBoard(snap.QaItems)
	proc := domain.ForumProceedings{
		ID:            o.nextID("proc"),
		SessionID:     session.ID,
		SchemaVersion: domain.SchemaVersion,
		Topic:         session.Topic,
		Frame:         frame,
		KeyEvidence:   keyEvidence(snap.StageEvents),
		Points:        snap.Points,
		TopQA:         topQA[:min(len(topQA), 5)],
		CreatedAt:     now,
	}
	rt := o.runtimeFor(session.ID)
	if o.concluder != nil {
		// 분석을 만들지 못해도 회의록은 남긴다(DATA-002).
		conclude := func(ctx context.Context) (domain.Decision, error) { return o.concluder.Conclude(ctx, snap) }
		if decision, err := rt.verdicts.result(ctx, verdictOf(snap), conclude); err == nil {
			proc.Decision = &decision
		}
	}
	if err := o.store.SaveProceedings(ctx, proc); err != nil {
		return domain.SessionSnapshot{}, err
	}
	if _, err := o.mutateSession(ctx, session.ID, func(s *domain.ForumSession) error {
		s.Proceedings = &proc
		s.Status = domain.StatusCompleted
		return nil
	}); err != nil {
		return domain.SessionSnapshot{}, err
	}
	rt.dropWork()
	return o.store.LoadSessionSnapshot(ctx, session.ID)
}

// keyEvidence lists what was brought forward, each thing once.
func keyEvidence(events []domain.StageEvent) []domain.Evidence {
	seen := make(map[string]bool)
	var out []domain.Evidence
	for _, ev := range events {
		for _, e := range ev.Evidence {
			if key := strings.TrimSpace(e.Summary); key != "" && !seen[key] && len(out) < maxKeyEvidence {
				seen[key] = true
				out = append(out, e)
			}
		}
	}
	return out
}
