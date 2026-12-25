package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"strings"
	"time"
)

func (o *Orchestrator) stepKeynote(ctx context.Context, snap domain.SessionSnapshot, phase domain.PhaseSpec) (domain.SessionSnapshot, error) {
	session := snap.Session
	speaker := findSpeakerByRoles(session.Participants, domain.RoleKeynoteSpeaker, domain.RoleModerator, domain.RolePresenter)
	now := time.Now().UTC()

	if snap.Frame == nil {
		req := BuildTurnContext(o.budget, session, phase, speaker, o.getOrCreateTurnState(session.ID, speaker.ID), nil, snap.IssueSummaries, snap.StageEvents, nil)
		turn, err := o.generateTurnWithRetry(ctx, req)
		if err != nil {
			return domain.SessionSnapshot{}, err
		}
		if turn.Act == "" {
			turn.Act = domain.ActFrame
		}
		framedBy := domain.FrameByModeratorAI
		if speaker.Role == domain.RoleKeynoteSpeaker {
			framedBy = domain.FrameByKeynoteSpeaker
		}
		frame := domain.DiscussionFrame{
			ID:            o.nextID("frame"),
			SessionID:     session.ID,
			SchemaVersion: domain.SchemaVersion,
			FramedBy:      framedBy,
			CoreQuestions: []string{session.Topic},
			ScopeAndRules: []string{"근거를 들어 말한다", "서로의 관점을 존중한다"},
			Subtopics:     []string{turn.Summary},
			TensionAxes:   []string{"빠른 변화와 안전함"},
			CreatedAt:     now,
		}
		if err := o.store.SaveDiscussionFrame(ctx, frame); err != nil {
			return domain.SessionSnapshot{}, err
		}
		session.Frame = &frame
		if _, err := o.appendNextEvent(ctx, session, phase, turn); err != nil {
			return domain.SessionSnapshot{}, err
		}
		o.updateTurnState(session.ID, speaker.ID, turn.Summary, turn.Summary)
	} else {
		turn := domain.SpeechTurn{
			SpeakerID: speaker.ID,
			Act:       domain.ActFrame,
			Summary:   strings.Join(snap.Frame.CoreQuestions, " / "),
			Body:      "오늘은 이 질문들을 함께 풀어 보겠습니다. " + strings.Join(snap.Frame.CoreQuestions, " "),
		}
		if _, err := o.appendNextEvent(ctx, session, phase, turn); err != nil {
			return domain.SessionSnapshot{}, err
		}
	}

	rt := o.runtimeFor(session.ID)
	rt.mu.Lock()
	rt.phaseProduced[domain.ArtifactDiscussionFrame] = true
	rt.mu.Unlock()

	if err := o.advancePhaseLocked(ctx, &session, false); err != nil {
		return domain.SessionSnapshot{}, err
	}
	return o.store.LoadSessionSnapshot(ctx, session.ID)
}

func (o *Orchestrator) stepPanel(ctx context.Context, snap domain.SessionSnapshot, phase domain.PhaseSpec) (domain.SessionSnapshot, error) {
	session := snap.Session
	rt := o.runtimeFor(session.ID)
	rt.mu.Lock()
	pending := rt.pendingIntervention
	rt.pendingIntervention = nil
	turnIdx := rt.panelTurnCount
	rt.mu.Unlock()

	debaters := make([]domain.Participant, 0)
	for _, p := range session.Participants {
		if p.Role == domain.RolePresenter || p.Role == domain.RoleGuestPanelist {
			debaters = append(debaters, p)
		}
	}
	if len(debaters) == 0 {
		debaters = session.Participants
	}
	if len(debaters) == 0 {
		return domain.SessionSnapshot{}, errors.New("no speakers available for panel phase")
	}

	speaker := debaters[turnIdx%len(debaters)]
	if pending != nil && pending.TargetID != "" {
		if found, ok := findParticipantByID(session.Participants, pending.TargetID); ok {
			speaker = found
		}
	}

	iv, opponentID := o.prepareInterventionForTurn(session, snap.StageEvents, speaker, pending)
	req := BuildTurnContext(o.budget, session, phase, speaker, o.getOrCreateTurnState(session.ID, speaker.ID), snap.Frame, snap.IssueSummaries, snap.StageEvents, iv)
	turn, err := o.generateTurnWithRetry(ctx, req)
	if err != nil {
		o.restorePendingIntervention(o.runtimeFor(session.ID), pending)
		return domain.SessionSnapshot{}, err
	}
	if pending != nil && pending.Kind == domain.InterventionDirectRebuttal {
		turn.SpeakerID = speaker.ID
		turn.Act = domain.ActRebuttal
		turn.TargetID = opponentID
	} else if turn.Act == "" {
		turn.Act = domain.ActRebuttal
	}
	if _, err := o.appendNextEvent(ctx, session, phase, turn); err != nil {
		return domain.SessionSnapshot{}, err
	}
	o.updateTurnState(session.ID, speaker.ID, turn.Summary, turn.Summary)

	rt.mu.Lock()
	rt.panelTurnCount++
	count := rt.panelTurnCount
	rt.phaseProduced[domain.ArtifactDebatePositions] = true
	rt.mu.Unlock()

	threshold := len(debaters) * 2
	if threshold < 4 {
		threshold = 4
	}
	if count >= threshold && session.CurrentPhaseIndex+1 < len(session.Blueprint.Phases) {
		if err := o.advancePhaseLocked(ctx, &session, false); err != nil {
			return domain.SessionSnapshot{}, err
		}
	}
	return o.store.LoadSessionSnapshot(ctx, session.ID)
}

func (o *Orchestrator) stepQA(ctx context.Context, snap domain.SessionSnapshot, phase domain.PhaseSpec) (domain.SessionSnapshot, error) {
	session := snap.Session
	ranked := domain.PrioritizeQaBoard(snap.QaItems)
	var target *domain.QaBoardItem
	for i := range ranked {
		if ranked[i].Status == "" || ranked[i].Status == domain.QaStatusOpen {
			target = &ranked[i]
			break
		}
	}
	if target == nil {
		return o.finalizeSession(ctx, snap)
	}

	if err := o.speakAnswer(ctx, snap, phase, *target, answerSpeaker(session.Participants)); err != nil {
		return domain.SessionSnapshot{}, err
	}

	rt := o.runtimeFor(session.ID)
	rt.mu.Lock()
	rt.phaseProduced[domain.ArtifactQAAnswers] = true
	rt.mu.Unlock()

	updatedSnap, err := o.store.LoadSessionSnapshot(ctx, session.ID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	if updatedSnap.Session.Status == domain.StatusPaused {
		// Paused while answering the last question: closing the forum waits for the resume.
		return updatedSnap, nil
	}
	for _, item := range updatedSnap.QaItems {
		if item.Status == "" || item.Status == domain.QaStatusOpen {
			return updatedSnap, nil
		}
	}
	return o.finalizeSession(ctx, updatedSnap)
}
