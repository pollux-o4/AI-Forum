package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"strings"
	"sync"
	"time"
)

func (o *Orchestrator) stepKeynote(ctx context.Context, snap domain.SessionSnapshot, phase domain.PhaseSpec) (domain.SessionSnapshot, error) {
	session := snap.Session
	speaker := findSpeakerByRoles(session.Participants, domain.RoleKeynoteSpeaker, domain.RoleModerator, domain.RolePresenter)
	now := time.Now().UTC()

	if snap.Frame == nil {
		req := BuildTurnContextWithBudget(o.budget, session, phase, speaker, o.getOrCreateTurnState(session.ID, speaker.ID), nil, snap.IssueSummaries, snap.StageEvents, nil)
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
			ScopeAndRules: []string{"근거 중심 발화", "상호 관점 존중"},
			Subtopics:     []string{turn.Summary},
			TensionAxes:   []string{"효율성 vs 안전성"},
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
			Body:      "개회 프레임 확정: " + strings.Join(snap.Frame.CoreQuestions, " / "),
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

func (o *Orchestrator) stepPresentation(ctx context.Context, snap domain.SessionSnapshot, phase domain.PhaseSpec) (domain.SessionSnapshot, error) {
	session := snap.Session
	presenters := make([]domain.Participant, 0)
	for _, p := range session.Participants {
		if p.Role == domain.RolePresenter {
			presenters = append(presenters, p)
		}
	}
	if len(presenters) == 0 {
		for _, p := range session.Participants {
			if p.Role == domain.RoleGuestPanelist {
				presenters = append(presenters, p)
			}
		}
	}
	if len(presenters) == 0 {
		return domain.SessionSnapshot{}, errors.New("no presenters available for presentation phase")
	}

	type presResult struct {
		speaker domain.Participant
		turn    domain.SpeechTurn
		err     error
	}
	results := make([]presResult, len(presenters))
	var wg sync.WaitGroup
	for i, sp := range presenters {
		wg.Add(1)
		go func(idx int, p domain.Participant) {
			defer wg.Done()
			// Blind parallel: RecentTurns is guaranteed nil by BuildTurnContextWithBudget.
			req := BuildTurnContextWithBudget(o.budget, session, phase, p, o.getOrCreateTurnState(session.ID, p.ID), snap.Frame, nil, nil, nil)
			turn, err := o.generateTurnWithRetry(ctx, req)
			if err == nil && (len(turn.Evidence) == 0 || len(turn.NewIssues) == 0) {
				hint := &domain.Intervention{
					ID:            o.nextID("repair"),
					SessionID:     session.ID,
					SchemaVersion: domain.SchemaVersion,
					Kind:          domain.InterventionInjectIssue,
					TargetID:      p.ID,
					Content:       "Please include concrete evidence and at least one raised issue.",
					Timestamp:     time.Now().UTC(),
				}
				req.Intervention = hint
				if retryTurn, retryErr := o.generateTurnWithRetry(ctx, req); retryErr == nil {
					turn = retryTurn
				}
			}
			results[idx] = presResult{speaker: p, turn: turn, err: err}
		}(i, sp)
	}
	wg.Wait()

	now := time.Now().UTC()
	for _, res := range results {
		if res.err != nil {
			return domain.SessionSnapshot{}, res.err
		}
		turn := res.turn
		if turn.Act == "" {
			turn.Act = domain.ActPresent
		}
		if len(turn.Evidence) == 0 {
			turn.Evidence = []domain.Evidence{{
				ID:      o.nextID("evd"),
				Summary: turn.Summary,
			}}
		}
		if len(turn.NewIssues) == 0 {
			turn.NewIssues = []domain.Issue{{
				ID:          o.nextID("iss"),
				Title:       res.speaker.Subtopic,
				Description: turn.Summary,
				RaisedBy:    res.speaker.ID,
			}}
		}
		summary := domain.IssueSummary{
			ID:            o.nextID("sum"),
			SessionID:     session.ID,
			SchemaVersion: domain.SchemaVersion,
			SpeakerID:     res.speaker.ID,
			Subtopic:      firstNonEmpty(res.speaker.Subtopic, session.Topic),
			Summary:       turn.Summary,
			Evidence:      turn.Evidence,
			Issues:        turn.NewIssues,
			CreatedAt:     now,
		}
		if err := o.store.SaveIssueSummary(ctx, summary); err != nil {
			return domain.SessionSnapshot{}, err
		}
		if _, err := o.appendNextEvent(ctx, session, phase, turn); err != nil {
			return domain.SessionSnapshot{}, err
		}
		o.updateTurnState(session.ID, res.speaker.ID, turn.Summary, turn.Summary)
	}

	rt := o.runtimeFor(session.ID)
	rt.mu.Lock()
	rt.phaseProduced[domain.ArtifactPresentationEvidence] = true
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
	req := BuildTurnContextWithBudget(o.budget, session, phase, speaker, o.getOrCreateTurnState(session.ID, speaker.ID), snap.Frame, snap.IssueSummaries, snap.StageEvents, iv)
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
