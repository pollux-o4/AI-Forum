package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
)

// ResolveRebuttalOpponent determines the opponent participant ID for a direct_rebuttal.
// Priority: valid payload["opponent_id"] != speakerID -> most recent other speaker in events
// -> first debater (presenter/guest_panelist) != speakerID -> "".
func ResolveRebuttalOpponent(participants []domain.Participant, events []domain.StageEvent, speakerID string, payload map[string]any) string {
	if payload != nil {
		if raw, ok := payload["opponent_id"].(string); ok {
			opp := strings.TrimSpace(raw)
			if opp != "" && opp != speakerID {
				if _, exists := findParticipantByID(participants, opp); exists {
					return opp
				}
			}
		}
	}
	for i := len(events) - 1; i >= 0; i-- {
		sp := strings.TrimSpace(events[i].SpeakerID)
		if sp != "" && sp != speakerID {
			return sp
		}
	}
	for _, p := range participants {
		if (p.Role == domain.RolePresenter || p.Role == domain.RoleGuestPanelist) && p.ID != speakerID {
			return p.ID
		}
	}
	return ""
}

func (o *Orchestrator) prepareInterventionForTurn(session domain.ForumSession, events []domain.StageEvent, speaker domain.Participant, pending *domain.Intervention) (*domain.Intervention, string) {
	if pending == nil {
		return nil, ""
	}
	cp := *pending
	if cp.Kind != domain.InterventionDirectRebuttal {
		return &cp, ""
	}
	opponentID := ResolveRebuttalOpponent(session.Participants, events, speaker.ID, cp.Payload)
	payload := make(map[string]any, len(cp.Payload)+2)
	for k, v := range cp.Payload {
		payload[k] = v
	}
	if opponentID != "" {
		payload["opponent_id"] = opponentID
		if opp, ok := findParticipantByID(session.Participants, opponentID); ok && strings.TrimSpace(opp.Name) != "" {
			payload["opponent_name"] = opp.Name
		}
	}
	cp.Payload = payload
	return &cp, opponentID
}

func (o *Orchestrator) stepPendingIntervention(ctx context.Context, snap domain.SessionSnapshot, currentPhase domain.PhaseSpec, pending *domain.Intervention) (domain.SessionSnapshot, error) {
	session := snap.Session
	speaker, ok := findParticipantByID(session.Participants, pending.TargetID)
	if !ok {
		return domain.SessionSnapshot{}, fmt.Errorf("unknown speaker participant: %s", pending.TargetID)
	}
	genPhase := domain.PhaseSpec{
		ID:            currentPhase.ID,
		Stage:         domain.StagePanel,
		Title:         currentPhase.Title,
		Purpose:       currentPhase.Purpose,
		ExecutionMode: domain.ExecInteractiveBoard,
	}
	iv, opponentID := o.prepareInterventionForTurn(session, snap.StageEvents, speaker, pending)
	req := BuildTurnContextWithBudget(o.budget, session, genPhase, speaker, o.getOrCreateTurnState(session.ID, speaker.ID), snap.Frame, snap.IssueSummaries, snap.StageEvents, iv)
	turn, err := o.generateTurnWithRetry(ctx, req)
	if err != nil {
		o.restorePendingIntervention(o.runtimeFor(session.ID), pending)
		return domain.SessionSnapshot{}, err
	}
	turn.SpeakerID = speaker.ID
	if pending.Kind == domain.InterventionDirectRebuttal {
		turn.Act = domain.ActRebuttal
		turn.TargetID = opponentID
	} else if turn.Act == "" {
		turn.Act = domain.ActClaim
	}
	if _, err := o.appendNextEvent(ctx, session, currentPhase, turn); err != nil {
		return domain.SessionSnapshot{}, err
	}
	o.updateTurnState(session.ID, speaker.ID, turn.Summary, turn.Summary)
	return o.store.LoadSessionSnapshot(ctx, session.ID)
}

func (o *Orchestrator) generateTurnWithRetry(ctx context.Context, req domain.TurnContext) (domain.SpeechTurn, error) {
	if o.driver == nil {
		return domain.SpeechTurn{}, errors.New("orchestrator requires a non-nil AgentDriver")
	}
	var lastErr error
	for attempt := 0; attempt < 2; attempt++ {
		turn, err := o.driver.GenerateTurn(ctx, req)
		if err == nil {
			if turn.SpeakerID == "" {
				turn.SpeakerID = req.Speaker.ID
			}
			if strings.TrimSpace(turn.Summary) == "" && strings.TrimSpace(turn.Body) != "" {
				turn.Summary = truncateChars(turn.Body, 120)
			}
			if strings.TrimSpace(turn.Body) == "" && strings.TrimSpace(turn.Summary) != "" {
				turn.Body = turn.Summary
			}
			return turn, nil
		}
		if errors.Is(err, ErrForumFull) {
			return domain.SpeechTurn{}, err
		}
		lastErr = err
		var rlErr *domain.RateLimitError
		if errors.As(err, &rlErr) {
			wait := rlErr.RetryAfter
			if wait <= 0 || wait > 200*time.Millisecond {
				wait = 200 * time.Millisecond
			}
			select {
			case <-ctx.Done():
				return domain.SpeechTurn{}, ctx.Err()
			case <-time.After(wait):
			}
		}
	}
	return domain.SpeechTurn{}, lastErr
}

func (o *Orchestrator) turnStateLocked(rt *sessionRuntime, sessionID, speakerID string) *domain.ReusableTurnState {
	st, ok := rt.turnStates[speakerID]
	if !ok {
		st = &domain.ReusableTurnState{
			ParticipantID: speakerID,
			TurnThreadID:  fmt.Sprintf("thread-%s-%s", sessionID, speakerID),
		}
		rt.turnStates[speakerID] = st
	}
	return st
}

func (o *Orchestrator) getOrCreateTurnState(sessionID, speakerID string) *domain.ReusableTurnState {
	rt := o.runtimeFor(sessionID)
	rt.mu.Lock()
	defer rt.mu.Unlock()
	return cloneTurnState(o.turnStateLocked(rt, sessionID, speakerID))
}

func (o *Orchestrator) updateTurnState(sessionID, speakerID, digest, claim string) {
	rt := o.runtimeFor(sessionID)
	rt.mu.Lock()
	defer rt.mu.Unlock()
	o.turnStateLocked(rt, sessionID, speakerID).Reuse(digest, claim)
}

func (o *Orchestrator) appendNextEvent(ctx context.Context, session domain.ForumSession, phase domain.PhaseSpec, turn domain.SpeechTurn) (domain.StageEvent, error) {
	choreo := o.translator.Translate(turn, session.Participants)
	ev := domain.StageEvent{
		ID:            o.nextID("ev"),
		SessionID:     session.ID,
		SchemaVersion: domain.SchemaVersion,
		PhaseID:       phase.ID,
		Stage:         phase.Stage,
		SpeakerID:     turn.SpeakerID,
		SpeechAct:     turn.Act,
		TargetID:      turn.TargetID,
		Summary:       turn.Summary,
		Body:          turn.Body,
		InnerThought:  turn.InnerThought,
		Choreography:  &choreo,
		TokenCount:    max(0, turn.TokenCount),
		Timestamp:     time.Now().UTC(),
	}
	if len(turn.IssueIDs) > 0 {
		ev.IssueID = turn.IssueIDs[0]
	}

	rt := o.runtimeFor(session.ID)
	rt.seqMu.Lock()
	existing, err := o.store.ListStageEvents(ctx, session.ID, rt.lastSeq)
	if err != nil {
		rt.seqMu.Unlock()
		return domain.StageEvent{}, err
	}
	for _, e := range existing {
		if e.Seq > rt.lastSeq {
			rt.lastSeq = e.Seq
		}
	}
	ev.Seq = rt.lastSeq + 1
	if err := ev.Validate(); err != nil {
		rt.seqMu.Unlock()
		return domain.StageEvent{}, err
	}
	if err := o.store.AppendStageEvent(ctx, ev); err != nil {
		rt.seqMu.Unlock()
		return domain.StageEvent{}, err
	}
	rt.lastSeq = ev.Seq
	rt.seqMu.Unlock()

	o.publish(session.ID, domain.WsStageEvent, ev.Seq, ev)
	return ev, nil
}
