package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
)

type interventionHandler func(context.Context, *sessionRuntime, *domain.ForumSession, domain.PhaseSpec, domain.Intervention) error

func (o *Orchestrator) interventionHandlers() map[domain.InterventionKind]interventionHandler {
	return map[domain.InterventionKind]interventionHandler{
		domain.InterventionPause:          o.handlePause,
		domain.InterventionResume:         o.handleResume,
		domain.InterventionSelectSpeaker:  o.handleNominateSpeaker,
		domain.InterventionDirectRebuttal: o.handleNominateSpeaker,
		domain.InterventionInjectIssue:    o.handleInjectIssue,
		domain.InterventionSummonGuest:    o.handleSummonGuest,
		domain.InterventionAdjustTone:     o.handleAdjustTone,
		domain.InterventionInsertPhase:    o.handleInsertPhase,
		domain.InterventionAdvancePhase:   o.handleAdvancePhase,
		domain.InterventionUserSpeech:     o.handleUserSpeech,
	}
}

// ApplyIntervention handles all 10 live user intervention kinds (FORUM-003).
func (o *Orchestrator) ApplyIntervention(ctx context.Context, sessionID string, iv domain.Intervention) (domain.SessionSnapshot, error) {
	if err := o.ensureStore(); err != nil {
		return domain.SessionSnapshot{}, err
	}
	if iv.ID == "" {
		iv.ID = o.nextID("iv")
	}
	iv.SessionID = sessionID
	iv.SchemaVersion = domain.SchemaVersion
	if iv.Timestamp.IsZero() {
		iv.Timestamp = time.Now().UTC()
	}
	if err := iv.Validate(); err != nil {
		return domain.SessionSnapshot{}, err
	}

	snap, err := o.store.LoadSessionSnapshot(ctx, sessionID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	session := snap.Session
	phase, err := currentPhase(session)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	rt := o.runtimeFor(sessionID)

	if handler, ok := o.interventionHandlers()[iv.Kind]; ok {
		if err := handler(ctx, rt, &session, phase, iv); err != nil {
			return domain.SessionSnapshot{}, err
		}
	}
	return o.store.LoadSessionSnapshot(ctx, sessionID)
}

func (o *Orchestrator) handlePause(ctx context.Context, _ *sessionRuntime, session *domain.ForumSession, _ domain.PhaseSpec, _ domain.Intervention) error {
	updated, err := o.mutateSession(ctx, session.ID, func(s *domain.ForumSession) error {
		if s.Status != domain.StatusCompleted {
			s.Status = domain.StatusPaused
		}
		return nil
	})
	if err != nil {
		return err
	}
	*session = updated
	return nil
}

func (o *Orchestrator) handleResume(ctx context.Context, _ *sessionRuntime, session *domain.ForumSession, _ domain.PhaseSpec, _ domain.Intervention) error {
	updated, err := o.mutateSession(ctx, session.ID, func(s *domain.ForumSession) error {
		if s.Status == domain.StatusCompleted {
			return nil
		}
		s.Status = domain.StatusRunning
		return nil
	})
	if err != nil {
		return err
	}
	*session = updated
	if updated.Status == domain.StatusRunning && updated.ControlMode == domain.ModeAuto {
		o.ensureAutoLoop(updated.ID)
		o.wakeAutoLoop(updated.ID)
	}
	return nil
}

func (o *Orchestrator) handleNominateSpeaker(_ context.Context, rt *sessionRuntime, session *domain.ForumSession, _ domain.PhaseSpec, iv domain.Intervention) error {
	if strings.TrimSpace(iv.TargetID) == "" {
		return errors.New("target_id is required for speaker nomination")
	}
	if _, ok := findParticipantByID(session.Participants, iv.TargetID); !ok {
		return fmt.Errorf("unknown participant target_id: %s", iv.TargetID)
	}
	rt.mu.Lock()
	cp := iv
	rt.pendingIntervention = &cp
	rt.mu.Unlock()
	return nil
}

func (o *Orchestrator) handleInjectIssue(ctx context.Context, _ *sessionRuntime, session *domain.ForumSession, phase domain.PhaseSpec, iv domain.Intervention) error {
	title := firstNonEmpty(iv.Content, "사용자 주입 쟁점")
	summary := domain.IssueSummary{
		ID:            o.nextID("sum"),
		SessionID:     session.ID,
		SchemaVersion: domain.SchemaVersion,
		SpeakerID:     "user",
		Subtopic:      title,
		Summary:       title,
		Evidence: []domain.Evidence{{
			ID:      o.nextID("evd"),
			Summary: title,
		}},
		Issues: []domain.Issue{{
			ID:          o.nextID("iss"),
			Title:       title,
			Description: title,
			RaisedBy:    "user",
		}},
		CreatedAt: iv.Timestamp,
	}
	if err := o.store.SaveIssueSummary(ctx, summary); err != nil {
		return err
	}
	_, err := o.appendNextEvent(ctx, *session, phase, domain.SpeechTurn{
		SpeakerID: "user",
		Act:       domain.ActQuestion,
		Summary:   title,
		Body:      title,
		IssueIDs:  []string{summary.Issues[0].ID},
	})
	return err
}

func (o *Orchestrator) handleSummonGuest(ctx context.Context, _ *sessionRuntime, session *domain.ForumSession, _ domain.PhaseSpec, iv domain.Intervention) error {
	guest := domain.Participant{
		ID:   firstNonEmpty(iv.TargetID, o.nextID("guest")),
		Name: payloadString(iv.Payload, "name", "초청 패널"),
		Role: domain.RoleGuestPanelist,
		Perspective: domain.Perspective{
			Domain:           payloadString(iv.Payload, "domain", "cross-domain"),
			Lens:             payloadString(iv.Payload, "lens", "외부 비판적 관점"),
			Stance:           firstNonEmpty(iv.Content, "counterpoint"),
			ProvocationLevel: 70,
		},
	}
	updated, err := o.mutateSession(ctx, session.ID, func(s *domain.ForumSession) error {
		s.Participants = append(s.Participants, guest)
		return nil
	})
	if err != nil {
		return err
	}
	*session = updated
	return nil
}

func (o *Orchestrator) handleAdjustTone(ctx context.Context, _ *sessionRuntime, session *domain.ForumSession, _ domain.PhaseSpec, iv domain.Intervention) error {
	updated, err := o.mutateSession(ctx, session.ID, func(s *domain.ForumSession) error {
		for i := range s.Participants {
			p := &s.Participants[i]
			if (p.Role == domain.RolePresenter || p.Role == domain.RoleGuestPanelist) && (iv.TargetID == "" || p.ID == iv.TargetID) {
				p.Perspective.ProvocationLevel = max(0, min(100, p.Perspective.ProvocationLevel+iv.ToneOffset))
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	*session = updated
	return nil
}

func (o *Orchestrator) handleInsertPhase(ctx context.Context, _ *sessionRuntime, session *domain.ForumSession, _ domain.PhaseSpec, iv domain.Intervention) error {
	spec := domain.PhaseSpec{
		ID:               payloadString(iv.Payload, "id", o.nextID("phase")),
		Stage:            domain.Stage(payloadString(iv.Payload, "stage", string(domain.StagePresentation))),
		Title:            payloadString(iv.Payload, "title", "보충 발표"),
		Purpose:          payloadString(iv.Payload, "purpose", "추가 쟁점 검증을 위한 동적 삽입 라운드"),
		ExecutionMode:    domain.ExecBlindParallel,
		RequiredArtifact: domain.ArtifactPresentationEvidence,
		AllowDynamicNext: true,
	}
	updated, err := o.mutateSession(ctx, session.ID, func(s *domain.ForumSession) error {
		nextBP, err := s.Blueprint.InsertPhase(s.CurrentPhaseIndex, spec)
		if err != nil {
			return err
		}
		s.Blueprint = nextBP
		return nil
	})
	if err != nil {
		return err
	}
	*session = updated
	return nil
}

func (o *Orchestrator) handleAdvancePhase(ctx context.Context, _ *sessionRuntime, session *domain.ForumSession, _ domain.PhaseSpec, _ domain.Intervention) error {
	return o.advancePhaseLocked(ctx, session, true)
}

func (o *Orchestrator) handleUserSpeech(ctx context.Context, _ *sessionRuntime, session *domain.ForumSession, phase domain.PhaseSpec, iv domain.Intervention) error {
	body := strings.TrimSpace(iv.Content)
	if body == "" {
		return errors.New("user_speech requires content")
	}
	act := domain.ActClaim
	if strings.HasSuffix(body, "?") {
		act = domain.ActQuestion
	}
	_, err := o.appendNextEvent(ctx, *session, phase, domain.SpeechTurn{
		SpeakerID: "user",
		Act:       act,
		Summary:   truncateChars(body, 120),
		Body:      body,
		TargetID:  iv.TargetID,
	})
	return err
}

func payloadString(payload map[string]any, key, fallback string) string {
	if payload != nil {
		if v, ok := payload[key].(string); ok && strings.TrimSpace(v) != "" {
			return v
		}
	}
	return fallback
}
