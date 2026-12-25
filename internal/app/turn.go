package app

import (
	"context"
	"errors"
	"maps"
	"slices"
	"strings"
	"time"

	"ai-forum/internal/domain"
)

const maxSummaryRunes = 200

// stageRule is what the server decides about a speech, whatever its writer says.
type stageRule struct {
	acts   []domain.SpeechAct // the first one replaces any act that is not listed
	raises int                // how many new points one speech may bring up
}

var (
	panelRule = stageRule{raises: 1, acts: []domain.SpeechAct{
		domain.ActClaim, domain.ActRebuttal, domain.ActEvidence, domain.ActQuestion, domain.ActConcession, domain.ActSynthesis,
	}}
	stageRules = map[domain.Stage]stageRule{
		domain.StageKeynote:      {acts: []domain.SpeechAct{domain.ActFrame}},
		domain.StagePresentation: {acts: []domain.SpeechAct{domain.ActPresent}, raises: 2},
		domain.StagePanel:        panelRule,
		domain.StageQA:           {acts: []domain.SpeechAct{domain.ActAnswer}},
	}
)

// play has one speech written and puts it on stage.
func (o *Orchestrator) play(ctx context.Context, snap domain.SessionSnapshot, phase domain.PhaseSpec, req domain.TurnContext) error {
	turn, err := o.speech(ctx, req)
	if err != nil {
		return err
	}
	_, err = o.appendNextEvent(ctx, snap, phase, turn)
	return err
}

// speech returns the speech prepared for exactly this question, or has it written now.
func (o *Orchestrator) speech(ctx context.Context, req domain.TurnContext) (domain.SpeechTurn, error) {
	return o.runtimeFor(req.SessionID).speeches.result(ctx, question(req), func(ctx context.Context) (domain.SpeechTurn, error) {
		return o.compose(ctx, req)
	})
}

// compose asks the driver, once more after a failure, and applies the server's part.
func (o *Orchestrator) compose(ctx context.Context, req domain.TurnContext) (domain.SpeechTurn, error) {
	if o.driver == nil {
		return domain.SpeechTurn{}, errors.New("orchestrator requires a non-nil AgentDriver")
	}
	var lastErr error
	for range 2 {
		turn, err := o.driver.GenerateTurn(ctx, req)
		if err == nil {
			return o.edit(req, turn), nil
		}
		if errors.Is(err, ErrForumFull) || ctx.Err() != nil {
			return domain.SpeechTurn{}, err
		}
		lastErr = err
		var limited *domain.RateLimitError
		if errors.As(err, &limited) {
			if err := defaultWait(ctx, retryWait(limited)); err != nil {
				return domain.SpeechTurn{}, err
			}
		}
	}
	return domain.SpeechTurn{}, lastErr
}

const maxRetryWait = 200 * time.Millisecond

func retryWait(limited *domain.RateLimitError) time.Duration {
	if limited.RetryAfter <= 0 {
		return maxRetryWait
	}
	return min(limited.RetryAfter, maxRetryWait)
}

// edit is the only place that fills in what a writer may not decide: who speaks, about which point,
// and with which ids.
func (o *Orchestrator) edit(req domain.TurnContext, turn domain.SpeechTurn) domain.SpeechTurn {
	rule, ok := stageRules[req.Phase.Stage]
	if !ok {
		rule = panelRule
	}
	turn.SpeakerID = req.Speaker.ID
	turn.Summary = truncateChars(firstNonEmpty(turn.Summary, truncateChars(turn.Body, 120)), maxSummaryRunes)
	turn.Body = firstNonEmpty(turn.Body, turn.Summary)
	if !slices.Contains(rule.acts, turn.Act) {
		turn.Act = rule.acts[0]
	}
	if iv := req.Intervention; iv != nil && iv.Kind == domain.InterventionDirectRebuttal {
		turn.Act, turn.TargetID = domain.ActRebuttal, payloadString(iv.Payload, "opponent_id", "")
	}
	turn.IssueID = ""
	if req.Focus != nil {
		turn.IssueID = req.Focus.ID
	}
	if turn.Act == domain.ActPresent {
		// A presentation without evidence or an issue would leave the panel nothing to talk about.
		if len(turn.Evidence) == 0 {
			turn.Evidence = []domain.Evidence{{Summary: turn.Summary}}
		}
		if len(turn.NewIssues) == 0 {
			turn.NewIssues = []domain.Issue{{Title: firstNonEmpty(req.Speaker.Subtopic, req.Topic), Description: turn.Summary}}
		}
	}
	turn.Evidence = turn.Evidence[:min(len(turn.Evidence), domain.MaxPointEvidence)]
	turn.NewIssues = turn.NewIssues[:min(len(turn.NewIssues), rule.raises)]
	evidence, issues := make([]domain.Evidence, len(turn.Evidence)), make([]domain.Issue, len(turn.NewIssues))
	for i, e := range turn.Evidence {
		e.ID = o.nextID("ev")
		evidence[i] = e
	}
	for i, iss := range turn.NewIssues {
		iss.ID, iss.RaisedBy, iss.Title = o.nextID("iss"), req.Speaker.ID, truncateChars(iss.Title, maxSummaryRunes)
		issues[i] = iss
	}
	turn.Evidence, turn.NewIssues = evidence, issues
	return turn
}

// ResolveRebuttalOpponent determines the opponent participant ID for a direct_rebuttal.
// Priority: valid payload["opponent_id"] != speakerID -> most recent other speaker in events
// -> first debater (presenter/guest_panelist) != speakerID -> "".
func ResolveRebuttalOpponent(participants []domain.Participant, events []domain.StageEvent, speakerID string, payload map[string]any) string {
	if opp := strings.TrimSpace(payloadString(payload, "opponent_id", "")); opp != "" && opp != speakerID {
		if _, exists := findParticipantByID(participants, opp); exists {
			return opp
		}
	}
	for i := len(events) - 1; i >= 0; i-- {
		if sp := strings.TrimSpace(events[i].SpeakerID); sp != "" && sp != speakerID {
			return sp
		}
	}
	for _, p := range withRoles(participants, domain.RolePresenter, domain.RoleGuestPanelist) {
		if p.ID != speakerID {
			return p.ID
		}
	}
	return ""
}

func prepareIntervention(snap domain.SessionSnapshot, speaker domain.Participant, picked domain.Intervention) (domain.Intervention, string) {
	if picked.Kind != domain.InterventionDirectRebuttal {
		return picked, ""
	}
	participants := snap.Session.Participants
	opponentID := ResolveRebuttalOpponent(participants, snap.StageEvents, speaker.ID, picked.Payload)
	payload := maps.Clone(picked.Payload)
	if payload == nil {
		payload = make(map[string]any, 2)
	}
	if opponentID != "" {
		payload["opponent_id"] = opponentID
		if opp, ok := findParticipantByID(participants, opponentID); ok && strings.TrimSpace(opp.Name) != "" {
			payload["opponent_name"] = opp.Name
		}
	}
	picked.Payload = payload
	return picked, opponentID
}

// stepNominated plays the speech the user asked for. If it cannot be written, the request stays.
func (o *Orchestrator) stepNominated(ctx context.Context, rt *sessionRuntime, snap domain.SessionSnapshot, phase domain.PhaseSpec, picked *domain.Intervention) (domain.SessionSnapshot, error) {
	req, err := o.nominatedTurn(snap, phase, *picked)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	if err := o.play(ctx, snap, phase, req); err != nil {
		rt.restore(picked)
		return domain.SessionSnapshot{}, err
	}
	return o.closePanelIfOver(ctx, snap, phase)
}

// appendNextEvent is the only way a speech gets on record. It also tells the screens which points changed.
func (o *Orchestrator) appendNextEvent(ctx context.Context, snap domain.SessionSnapshot, phase domain.PhaseSpec, turn domain.SpeechTurn) (domain.StageEvent, error) {
	session := snap.Session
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
		IssueID:       turn.IssueID,
		Summary:       turn.Summary,
		Body:          turn.Body,
		InnerThought:  turn.InnerThought,
		Evidence:      turn.Evidence,
		Raised:        turn.NewIssues,
		Choreography:  &choreo,
		TokenCount:    max(0, turn.TokenCount),
		Timestamp:     time.Now().UTC(),
	}
	events, err := o.record(ctx, &ev)
	if err != nil {
		return domain.StageEvent{}, err
	}
	o.publish(session.ID, domain.WsStageEvent, ev.Seq, ev)
	if changed := domain.ForumBoard(snap.Frame, events).Since(ev.Seq - 1); len(changed) > 0 {
		o.publish(session.ID, domain.WsBoardUpdate, ev.Seq, changed)
	}
	return ev, nil
}

// record gives the speech the next number and returns the whole timeline with it.
func (o *Orchestrator) record(ctx context.Context, ev *domain.StageEvent) ([]domain.StageEvent, error) {
	rt := o.runtimeFor(ev.SessionID)
	rt.seqMu.Lock()
	defer rt.seqMu.Unlock()
	events, err := o.store.ListStageEvents(ctx, ev.SessionID, 0)
	if err != nil {
		return nil, err
	}
	ev.Seq = 1
	if n := len(events); n > 0 {
		ev.Seq = events[n-1].Seq + 1
	}
	if err := ev.Validate(); err != nil {
		return nil, err
	}
	if err := o.store.AppendStageEvent(ctx, *ev); err != nil {
		return nil, err
	}
	return append(events, *ev), nil
}
