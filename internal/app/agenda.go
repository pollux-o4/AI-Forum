package app

import (
	"context"
	"errors"
	"slices"

	"ai-forum/internal/domain"
)

// The agenda decides who speaks next and about what. It reads only the record, so the same answer
// comes out after a restart, and a speech can be written before its turn comes (FORUM-012).

// nextTurns lists what will be asked next. A presentation round asks several speakers at once.
func (o *Orchestrator) nextTurns(snap domain.SessionSnapshot, pending *domain.Intervention) ([]domain.TurnContext, error) {
	phase, err := currentPhase(snap.Session)
	if err != nil {
		return nil, err
	}
	one := func(req domain.TurnContext, err error) ([]domain.TurnContext, error) {
		if err != nil {
			return nil, err
		}
		return []domain.TurnContext{req}, nil
	}
	if pending != nil {
		return one(o.nominatedTurn(snap, phase, *pending))
	}
	switch phase.Stage {
	case domain.StageKeynote:
		if snap.Frame != nil {
			return nil, nil
		}
		return one(o.keynoteTurn(snap, phase), nil)
	case domain.StagePresentation:
		var turns []domain.TurnContext
		for _, p := range waitingPresenters(snap, phase) {
			turns = append(turns, BuildTurnContext(o.budget, snap, phase, p, nil))
		}
		return turns, nil
	case domain.StageQA:
		if item := nextQuestion(snap.QaItems); item != nil {
			return one(o.answerTurn(snap, phase, *item, answerSpeaker(snap.Session.Participants)), nil)
		}
		return nil, nil
	default:
		return one(o.panelTurn(snap, phase))
	}
}

func (o *Orchestrator) keynoteTurn(snap domain.SessionSnapshot, phase domain.PhaseSpec) domain.TurnContext {
	speaker := findSpeakerByRoles(snap.Session.Participants, domain.RoleKeynoteSpeaker, domain.RoleModerator, domain.RolePresenter)
	return BuildTurnContext(o.budget, snap, phase, speaker, nil)
}

// presentersOf falls back to the guests, so a lineup without presenters still has this phase.
func presentersOf(session domain.ForumSession) []domain.Participant {
	for _, role := range []domain.ParticipantRole{domain.RolePresenter, domain.RoleGuestPanelist} {
		if found := withRoles(session.Participants, role); len(found) > 0 {
			return found
		}
	}
	return nil
}

func waitingPresenters(snap domain.SessionSnapshot, phase domain.PhaseSpec) []domain.Participant {
	return slices.DeleteFunc(presentersOf(snap.Session), func(p domain.Participant) bool {
		return slices.ContainsFunc(snap.StageEvents, func(ev domain.StageEvent) bool {
			return ev.PhaseID == phase.ID && ev.SpeakerID == p.ID && ev.SpeechAct == domain.ActPresent
		})
	})
}

// debaters are the speakers of a panel, or everyone when the lineup has none.
func debaters(session domain.ForumSession) []domain.Participant {
	if found := withRoles(session.Participants, domain.RolePresenter, domain.RoleGuestPanelist); len(found) > 0 {
		return found
	}
	return session.Participants
}

// panelTurns counts the speeches of a panel by speaker. Answers to the audience are not part of it.
func panelTurns(snap domain.SessionSnapshot, phase domain.PhaseSpec) (count map[string]int, total int, last string) {
	count = make(map[string]int)
	for _, ev := range snap.StageEvents {
		if ev.PhaseID == phase.ID && ev.SpeakerID != domain.FromUser && ev.SpeechAct != domain.ActAnswer {
			count[ev.SpeakerID]++
			total++
			last = ev.SpeakerID
		}
	}
	return count, total, last
}

// panelTurn takes up the most pressing point and gives the floor to whoever spoke least among those who
// can answer it.
func (o *Orchestrator) panelTurn(snap domain.SessionSnapshot, phase domain.PhaseSpec) (domain.TurnContext, error) {
	panel := debaters(snap.Session)
	if len(panel) == 0 {
		return domain.TurnContext{}, errors.New("no speakers available for panel phase")
	}
	count, _, last := panelTurns(snap, phase)
	point := snap.Points.FocusFor("")
	cost := func(p domain.Participant) int {
		c := 2 * count[p.ID]
		if p.ID == last {
			c++
		}
		if point != nil && point.LastBy() == p.ID {
			c += 4 * maxHostedTurns
		}
		return c
	}
	speaker := slices.MinFunc(panel, func(a, b domain.Participant) int { return cost(a) - cost(b) })
	return BuildTurnContext(o.budget, snap, phase, speaker, nil), nil
}

// panelOver ends a panel once everyone has spoken and nothing is left to settle, or at the limit.
func panelOver(snap domain.SessionSnapshot, phase domain.PhaseSpec) bool {
	panel := debaters(snap.Session)
	count, total, _ := panelTurns(snap, phase)
	if total >= max(4, 2*len(panel)) {
		return true
	}
	silent := slices.ContainsFunc(panel, func(p domain.Participant) bool { return count[p.ID] == 0 })
	return !silent && !snap.Points.Live()
}

// nominatedTurn lets the speaker the user picked talk now, in any phase.
func (o *Orchestrator) nominatedTurn(snap domain.SessionSnapshot, phase domain.PhaseSpec, picked domain.Intervention) (domain.TurnContext, error) {
	speaker, ok := findParticipantByID(snap.Session.Participants, picked.TargetID)
	if !ok {
		return domain.TurnContext{}, errors.New("unknown speaker participant: " + picked.TargetID)
	}
	phase.Stage, phase.ExecutionMode = domain.StagePanel, domain.ExecInteractiveBoard
	iv, opponentID := prepareIntervention(snap, speaker, picked)
	req := BuildTurnContext(o.budget, snap, phase, speaker, &iv)
	if opponentID != "" {
		if held := snap.Points.HeldBy(opponentID); held != nil {
			req.Focus = held
		}
	}
	return req, nil
}

func nextQuestion(items []domain.QaBoardItem) *domain.QaBoardItem {
	for _, item := range domain.PrioritizeQaBoard(items) {
		if item.Status == "" || item.Status == domain.QaStatusOpen {
			return &item
		}
	}
	return nil
}

func (o *Orchestrator) answerTurn(snap domain.SessionSnapshot, phase domain.PhaseSpec, item domain.QaBoardItem, speaker domain.Participant) domain.TurnContext {
	phase.Stage, phase.ExecutionMode = domain.StageQA, domain.ExecInteractiveBoard
	return BuildTurnContext(o.budget, snap, phase, speaker, &domain.Intervention{
		ID: "ask-" + item.ID, SessionID: snap.Session.ID, SchemaVersion: domain.SchemaVersion,
		Kind: domain.InterventionSelectSpeaker, TargetID: speaker.ID, Content: item.Prompt,
	})
}

func withRoles(participants []domain.Participant, roles ...domain.ParticipantRole) []domain.Participant {
	var out []domain.Participant
	for _, p := range participants {
		if slices.Contains(roles, p.Role) {
			out = append(out, p)
		}
	}
	return out
}

// prepare writes the next speech, or the conclusion, while the audience reads this one. A step already
// under way is left alone: it changes the record, and what comes after it is not known yet.
func (o *Orchestrator) prepare(snap domain.SessionSnapshot) {
	if o.pace <= 0 || !playsAlone(snap.Session) || (snap.Session.Engine.Hosted() && len(snap.StageEvents) >= maxHostedTurns) {
		return
	}
	rt := o.runtimeFor(snap.Session.ID)
	if !rt.stepMu.TryLock() {
		return
	}
	defer rt.stepMu.Unlock()
	turns, err := o.nextTurns(snap, rt.pending())
	if err != nil {
		return // the step itself reports it
	}
	o.writeAhead(rt, turns)
	if len(turns) == 0 && snap.Session.CurrentStage == domain.StageQA && o.concluder != nil {
		rt.verdicts.start(verdictOf(snap), func(ctx context.Context) (domain.Decision, error) { return o.concluder.Conclude(ctx, snap) })
	}
}

func (o *Orchestrator) writeAhead(rt *sessionRuntime, turns []domain.TurnContext) {
	keys := make([]string, len(turns))
	for i, req := range turns {
		keys[i] = question(req)
	}
	rt.speeches.only(keys...)
	for i, req := range turns {
		rt.speeches.start(keys[i], func(ctx context.Context) (domain.SpeechTurn, error) { return o.compose(ctx, req) })
	}
}

// verdictOf names everything a conclusion is drawn from. Speeches are only ever added, so the last one stands for all.
func verdictOf(snap domain.SessionSnapshot) string {
	return question(snap.Session.Topic, snap.Session.Participants, lastSpeech(snap).Seq)
}
