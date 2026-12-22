package app

import (
	"ai-forum/internal/domain"
	"context"
	"strings"
	"time"
)

func (o *Orchestrator) finalizeSession(ctx context.Context, snap domain.SessionSnapshot) (domain.SessionSnapshot, error) {
	session := snap.Session
	now := time.Now().UTC()

	var frame domain.DiscussionFrame
	if snap.Frame != nil {
		frame = *snap.Frame
	} else {
		frame = domain.DiscussionFrame{
			ID:            o.nextID("frame"),
			SessionID:     session.ID,
			SchemaVersion: domain.SchemaVersion,
			FramedBy:      domain.FrameByModeratorAI,
			CoreQuestions: []string{session.Topic},
			CreatedAt:     now,
		}
	}

	var keyEvidence []domain.Evidence
	var issues []domain.Issue
	for _, s := range snap.IssueSummaries {
		keyEvidence = append(keyEvidence, s.Evidence...)
		issues = append(issues, s.Issues...)
	}

	agreements := make([]string, 0)
	tradeoffs := make([]string, 0)
	for _, ev := range snap.StageEvents {
		switch ev.SpeechAct {
		case domain.ActSynthesis, domain.ActConcession:
			agreements = append(agreements, ev.Summary)
		case domain.ActRebuttal:
			tradeoffs = append(tradeoffs, ev.Summary)
		}
	}

	topQA := domain.PrioritizeQaBoard(snap.QaItems)
	if len(topQA) > 5 {
		topQA = topQA[:5]
	}

	seeds := []string{session.Topic + " — 심화 후속 포럼"}
	for _, iss := range issues {
		if strings.TrimSpace(iss.Title) != "" {
			seeds = append(seeds, iss.Title+" 집중 토론")
			break
		}
	}

	proc := domain.ForumProceedings{
		ID:               o.nextID("proc"),
		SessionID:        session.ID,
		SchemaVersion:    domain.SchemaVersion,
		Topic:            session.Topic,
		Frame:            frame,
		KeyEvidence:      keyEvidence,
		Issues:           issues,
		Agreements:       agreements,
		OpenTradeoffs:    tradeoffs,
		TopQA:            topQA,
		SpinOffSeedTopic: seeds,
		CreatedAt:        now,
	}
	if o.concluder != nil {
		// 분석을 만들지 못해도 회의록은 남긴다(DATA-002).
		if decision, err := o.concluder.Conclude(ctx, snap); err == nil {
			proc.Decision = &decision
		}
	}
	if err := o.store.SaveProceedings(ctx, proc); err != nil {
		return domain.SessionSnapshot{}, err
	}

	o.publish(session.ID, domain.WsProceedings, 0, proc)
	if _, err := o.mutateSession(ctx, session.ID, func(s *domain.ForumSession) error {
		s.Proceedings = &proc
		s.Status = domain.StatusCompleted
		return nil
	}); err != nil {
		return domain.SessionSnapshot{}, err
	}
	return o.store.LoadSessionSnapshot(ctx, session.ID)
}
