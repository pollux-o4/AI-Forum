package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// CreateSessionInput holds the parameters required to create a new forum session.
type CreateSessionInput struct {
	ID           string
	Topic        string
	Blueprint    domain.ForumBlueprint
	Participants []domain.Participant
	ControlMode  domain.ControlMode
	VenueTheme   domain.VenueTheme
	InitialFrame *domain.DiscussionFrame
	SeedQaItems  []domain.QaBoardItem
}

type sessionRuntime struct {
	mu                  sync.Mutex
	stepMu              sync.Mutex
	seqMu               sync.Mutex
	lastSeq             int64
	turnStates          map[string]*domain.ReusableTurnState
	pendingIntervention *domain.Intervention
	panelTurnCount      int
	phaseProduced       map[domain.ArtifactKey]bool
	autoCancel          context.CancelFunc
	autoWake            chan struct{}
}

// OrchestratorOption configures optional Orchestrator behavior.
type OrchestratorOption func(*Orchestrator)

// WithPace sets the delay between turns in auto mode.
func WithPace(d time.Duration) OrchestratorOption {
	return func(o *Orchestrator) {
		if d < 0 {
			d = 0
		}
		o.pace = d
	}
}

// WithWaitFunc injects the wait function used by the auto loop between turns.
func WithWaitFunc(fn func(context.Context, time.Duration) error) OrchestratorOption {
	return func(o *Orchestrator) {
		if fn != nil {
			o.waitFunc = fn
		}
	}
}

func defaultWait(ctx context.Context, d time.Duration) error {
	if d <= 0 {
		return ctx.Err()
	}
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
}

// Orchestrator drives the event-driven, zero-polling forum lifecycle (FORUM-001..003, COST-001).
type Orchestrator struct {
	store       domain.ForumStore
	driver      domain.AgentDriver
	translator  domain.ChoreographyTranslator
	broadcaster domain.EventBroadcaster
	budget      ContextBudget
	pace        time.Duration
	waitFunc    func(context.Context, time.Duration) error

	idSeq    atomic.Int64
	mu       sync.Mutex
	runtimes map[string]*sessionRuntime
}

// NewOrchestrator constructs an Orchestrator. If translator is nil, DefaultChoreographyTranslator is used.
func NewOrchestrator(
	store domain.ForumStore,
	driver domain.AgentDriver,
	translator domain.ChoreographyTranslator,
	broadcaster domain.EventBroadcaster,
	opts ...OrchestratorOption,
) *Orchestrator {
	if translator == nil {
		translator = DefaultChoreographyTranslator{}
	}
	o := &Orchestrator{
		store:       store,
		driver:      driver,
		translator:  translator,
		broadcaster: broadcaster,
		budget:      DefaultContextBudget(),
		waitFunc:    defaultWait,
		runtimes:    make(map[string]*sessionRuntime),
	}
	for _, opt := range opts {
		if opt != nil {
			opt(o)
		}
	}
	return o
}

// PollingCalls always returns 0 because the orchestrator is strictly event/channel-driven (COST-001).
func (o *Orchestrator) PollingCalls() int {
	return 0
}

func (o *Orchestrator) nextID(prefix string) string {
	n := o.idSeq.Add(1)
	return fmt.Sprintf("%s-%d-%d", prefix, time.Now().UTC().UnixNano(), n)
}

func (o *Orchestrator) runtimeFor(sessionID string) *sessionRuntime {
	o.mu.Lock()
	defer o.mu.Unlock()
	rt, ok := o.runtimes[sessionID]
	if !ok {
		rt = &sessionRuntime{
			turnStates:    make(map[string]*domain.ReusableTurnState),
			phaseProduced: make(map[domain.ArtifactKey]bool),
			autoWake:      make(chan struct{}, 1),
		}
		o.runtimes[sessionID] = rt
	}
	return rt
}

func (o *Orchestrator) publish(sessionID string, msgType domain.WsMessageType, seq int64, payload any) {
	if o.broadcaster == nil {
		return
	}
	o.broadcaster.Publish(sessionID, domain.WsMessage{
		Type:          msgType,
		SessionID:     sessionID,
		SchemaVersion: domain.SchemaVersion,
		Seq:           seq,
		Payload:       payload,
		Timestamp:     time.Now().UTC(),
	})
}

func (o *Orchestrator) ensureStore() error {
	if o.store == nil {
		return errors.New("orchestrator requires a non-nil ForumStore")
	}
	return nil
}

// CreateSession validates participant diversity, initializes the blueprint and initial records,
// persists them, and broadcasts WsSessionUpdate and WsSnapshot.
func (o *Orchestrator) CreateSession(ctx context.Context, input CreateSessionInput) (domain.SessionSnapshot, error) {
	if err := o.ensureStore(); err != nil {
		return domain.SessionSnapshot{}, err
	}
	topic := strings.TrimSpace(input.Topic)
	if topic == "" {
		return domain.SessionSnapshot{}, errors.New("session topic is required")
	}
	if err := domain.ValidateLineupDiversity(input.Participants); err != nil {
		return domain.SessionSnapshot{}, err
	}

	bp := input.Blueprint
	if len(bp.Phases) == 0 {
		bp = domain.DefaultStandardForumBlueprint()
	}

	mode := input.ControlMode
	if mode == "" {
		mode = domain.ModeManualIntervention
	}
	if mode != domain.ModeAuto && mode != domain.ModeManualIntervention {
		return domain.SessionSnapshot{}, errors.New("unsupported control_mode: " + string(mode))
	}

	venue := input.VenueTheme
	if venue == "" {
		venue = domain.DefaultVenueTheme()
	}
	if err := venue.Validate(); err != nil {
		return domain.SessionSnapshot{}, err
	}

	sessionID := strings.TrimSpace(input.ID)
	if sessionID == "" {
		sessionID = o.nextID("session")
	}
	now := time.Now().UTC()

	session := domain.ForumSession{
		ID:                sessionID,
		SchemaVersion:     domain.SchemaVersion,
		Topic:             topic,
		Blueprint:         bp,
		CurrentPhaseIndex: 0,
		CurrentStage:      bp.Phases[0].Stage,
		ControlMode:       mode,
		VenueTheme:        venue,
		Status:            domain.StatusDraft,
		Participants:      slices.Clone(input.Participants),
		CreatedAt:         now,
		UpdatedAt:         now,
	}

	rt := o.runtimeFor(sessionID)

	if input.InitialFrame != nil {
		frame := *input.InitialFrame
		if frame.ID == "" {
			frame.ID = o.nextID("frame")
		}
		frame.SessionID = sessionID
		frame.SchemaVersion = domain.SchemaVersion
		if frame.CreatedAt.IsZero() {
			frame.CreatedAt = now
		}
		if err := frame.ValidateEnvelope(); err != nil {
			return domain.SessionSnapshot{}, err
		}
		session.Frame = &frame
		rt.mu.Lock()
		rt.phaseProduced[domain.ArtifactDiscussionFrame] = true
		rt.mu.Unlock()
	}

	if err := session.Validate(); err != nil {
		return domain.SessionSnapshot{}, err
	}
	if err := o.store.SaveSession(ctx, session); err != nil {
		return domain.SessionSnapshot{}, err
	}
	if session.Frame != nil {
		if err := o.store.SaveDiscussionFrame(ctx, *session.Frame); err != nil {
			return domain.SessionSnapshot{}, err
		}
	}

	for _, item := range input.SeedQaItems {
		if item.ID == "" {
			item.ID = o.nextID("qa")
		}
		item.SessionID = sessionID
		item.SchemaVersion = domain.SchemaVersion
		if item.Status == "" {
			item.Status = domain.QaStatusOpen
		}
		if item.CreatedAt == "" {
			item.CreatedAt = now.Format(time.RFC3339Nano)
		}
		item.UpdatedAt = now.Format(time.RFC3339Nano)
		item.RecalculatePriority()
		if err := item.Validate(); err != nil {
			return domain.SessionSnapshot{}, err
		}
		if err := o.store.SaveQaItem(ctx, item); err != nil {
			return domain.SessionSnapshot{}, err
		}
	}

	snap, err := o.store.LoadSessionSnapshot(ctx, sessionID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	o.publish(sessionID, domain.WsSessionUpdate, 0, snap.Session)
	o.publish(sessionID, domain.WsSnapshot, 0, snap)
	return snap, nil
}

// StartSession transitions the session to StatusRunning and starts the event-driven auto loop if in ModeAuto.
func (o *Orchestrator) StartSession(ctx context.Context, sessionID string) (domain.SessionSnapshot, error) {
	if err := o.ensureStore(); err != nil {
		return domain.SessionSnapshot{}, err
	}
	session, err := o.store.GetSession(ctx, sessionID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	if session.Status == domain.StatusCompleted {
		return o.store.LoadSessionSnapshot(ctx, sessionID)
	}
	session.Status = domain.StatusRunning
	session.UpdatedAt = time.Now().UTC()
	if err := o.store.SaveSession(ctx, session); err != nil {
		return domain.SessionSnapshot{}, err
	}
	o.publish(sessionID, domain.WsSessionUpdate, 0, session)

	if session.ControlMode == domain.ModeAuto {
		o.ensureAutoLoop(sessionID)
		o.wakeAutoLoop(sessionID)
	}
	return o.store.LoadSessionSnapshot(ctx, sessionID)
}

func (o *Orchestrator) ensureAutoLoop(sessionID string) {
	rt := o.runtimeFor(sessionID)
	rt.mu.Lock()
	if rt.autoCancel != nil {
		rt.mu.Unlock()
		return
	}
	loopCtx, cancel := context.WithCancel(context.Background())
	rt.autoCancel = cancel
	wake := rt.autoWake
	rt.mu.Unlock()

	go func() {
		defer func() {
			rt.mu.Lock()
			rt.autoCancel = nil
			rt.mu.Unlock()
		}()
		for {
			select {
			case <-loopCtx.Done():
				return
			case <-wake:
				for {
					select {
					case <-loopCtx.Done():
						return
					default:
					}
					sess, err := o.store.GetSession(loopCtx, sessionID)
					if err != nil || sess.Status != domain.StatusRunning || sess.ControlMode != domain.ModeAuto {
						break
					}
					if _, err := o.StepNext(loopCtx, sessionID); err != nil {
						o.publish(sessionID, domain.WsError, 0, map[string]string{"error": err.Error()})
						break
					}
					if o.pace > 0 {
						if err := o.waitFunc(loopCtx, o.pace); err != nil {
							return
						}
					}
				}
			}
		}
	}()
}

func (o *Orchestrator) wakeAutoLoop(sessionID string) {
	rt := o.runtimeFor(sessionID)
	select {
	case rt.autoWake <- struct{}{}:
	default:
	}
}

// StopAutoLoops cancels all active background auto-mode loops cleanly.
func (o *Orchestrator) StopAutoLoops() {
	o.mu.Lock()
	rts := make([]*sessionRuntime, 0, len(o.runtimes))
	for _, rt := range o.runtimes {
		rts = append(rts, rt)
	}
	o.mu.Unlock()

	for _, rt := range rts {
		rt.mu.Lock()
		if rt.autoCancel != nil {
			rt.autoCancel()
			rt.autoCancel = nil
		}
		rt.mu.Unlock()
	}
}

// StepNext executes the next logical forum beat for the session's current phase.
func (o *Orchestrator) StepNext(ctx context.Context, sessionID string) (domain.SessionSnapshot, error) {
	if err := o.ensureStore(); err != nil {
		return domain.SessionSnapshot{}, err
	}
	rt := o.runtimeFor(sessionID)
	rt.stepMu.Lock()
	defer rt.stepMu.Unlock()

	snap, err := o.store.LoadSessionSnapshot(ctx, sessionID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	session := snap.Session
	if session.Status == domain.StatusCompleted {
		return snap, nil
	}
	if session.Status == domain.StatusDraft {
		session.Status = domain.StatusRunning
		session.UpdatedAt = time.Now().UTC()
		if err := o.store.SaveSession(ctx, session); err != nil {
			return domain.SessionSnapshot{}, err
		}
	}
	if session.Status == domain.StatusPaused {
		return snap, nil
	}

	phase := session.Blueprint.Phases[session.CurrentPhaseIndex]
	if phase.Stage != domain.StagePanel {
		if pending := o.takePendingIntervention(rt); pending != nil {
			return o.stepPendingIntervention(ctx, snap, phase, pending)
		}
	}

	switch phase.Stage {
	case domain.StageKeynote:
		return o.stepKeynote(ctx, snap, phase)
	case domain.StagePresentation:
		return o.stepPresentation(ctx, snap, phase)
	case domain.StagePanel:
		return o.stepPanel(ctx, snap, phase)
	case domain.StageQA:
		return o.stepQA(ctx, snap, phase)
	default:
		return o.stepPanel(ctx, snap, phase)
	}
}

// restorePendingIntervention은 발언 생성이 실패했을 때 지목을 되돌려, 다시 시도하면 이어지게 한다.
func (o *Orchestrator) restorePendingIntervention(rt *sessionRuntime, pending *domain.Intervention) {
	rt.mu.Lock()
	defer rt.mu.Unlock()
	if rt.pendingIntervention == nil {
		rt.pendingIntervention = pending
	}
}

func (o *Orchestrator) takePendingIntervention(rt *sessionRuntime) *domain.Intervention {
	rt.mu.Lock()
	defer rt.mu.Unlock()
	pending := rt.pendingIntervention
	rt.pendingIntervention = nil
	return pending
}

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

func (o *Orchestrator) getOrCreateTurnState(sessionID, speakerID string) *domain.ReusableTurnState {
	rt := o.runtimeFor(sessionID)
	rt.mu.Lock()
	defer rt.mu.Unlock()
	st, ok := rt.turnStates[speakerID]
	if !ok {
		st = &domain.ReusableTurnState{
			ParticipantID: speakerID,
			TurnThreadID:  fmt.Sprintf("thread-%s-%s", sessionID, speakerID),
		}
		rt.turnStates[speakerID] = st
	}
	return cloneTurnState(st)
}

func (o *Orchestrator) updateTurnState(sessionID, speakerID, digest, claim string) {
	rt := o.runtimeFor(sessionID)
	rt.mu.Lock()
	defer rt.mu.Unlock()
	st, ok := rt.turnStates[speakerID]
	if !ok {
		st = &domain.ReusableTurnState{
			ParticipantID: speakerID,
			TurnThreadID:  fmt.Sprintf("thread-%s-%s", sessionID, speakerID),
		}
		rt.turnStates[speakerID] = st
	}
	st.Reuse(digest, claim)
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

func (o *Orchestrator) advancePhaseLocked(ctx context.Context, session *domain.ForumSession, userOverride bool) error {
	rt := o.runtimeFor(session.ID)
	rt.mu.Lock()
	produced := make(map[domain.ArtifactKey]bool, len(rt.phaseProduced))
	for k, v := range rt.phaseProduced {
		produced[k] = v
	}
	rt.mu.Unlock()

	nextIdx := session.CurrentPhaseIndex + 1
	if nextIdx >= len(session.Blueprint.Phases) {
		return nil
	}
	if err := session.Blueprint.ValidateAdvance(session.CurrentPhaseIndex, nextIdx, produced, userOverride); err != nil {
		return err
	}
	session.CurrentPhaseIndex = nextIdx
	session.CurrentStage = session.Blueprint.Phases[nextIdx].Stage
	session.UpdatedAt = time.Now().UTC()
	if err := o.store.SaveSession(ctx, *session); err != nil {
		return err
	}
	o.publish(session.ID, domain.WsSessionUpdate, 0, *session)
	return nil
}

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

	var speaker domain.Participant
	if pending != nil && pending.TargetID != "" {
		if found, ok := findParticipantByID(session.Participants, pending.TargetID); ok {
			speaker = found
		} else {
			speaker = debaters[turnIdx%len(debaters)]
		}
	} else {
		speaker = debaters[turnIdx%len(debaters)]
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

	speaker := findSpeakerByRoles(session.Participants, domain.RolePresenter, domain.RoleGuestPanelist, domain.RoleModerator)
	iv := &domain.Intervention{
		ID:            o.nextID("qa-iv"),
		SessionID:     session.ID,
		SchemaVersion: domain.SchemaVersion,
		Kind:          domain.InterventionSelectSpeaker,
		TargetID:      speaker.ID,
		Content:       target.Prompt,
		Timestamp:     time.Now().UTC(),
	}
	req := BuildTurnContextWithBudget(o.budget, session, phase, speaker, o.getOrCreateTurnState(session.ID, speaker.ID), snap.Frame, snap.IssueSummaries, snap.StageEvents, iv)
	turn, err := o.generateTurnWithRetry(ctx, req)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	if turn.Act == "" {
		turn.Act = domain.ActAnswer
	}

	refs := make([]string, 0, len(target.Contributions))
	for _, c := range target.Contributions {
		refs = append(refs, c.ID)
	}
	ans := domain.HigherOrderAnswer{
		SpeakerID:               speaker.ID,
		ConventionAudit:         turn.Summary,
		TradeoffAnalysis:        firstNonEmpty(turn.InnerThought, "청중 경험·대안과 핵심 근거의 트레이드오프 검토"),
		ElevatedSynthesis:       turn.Body,
		ReferencedContributions: refs,
		AnsweredAt:              time.Now().UTC().Format(time.RFC3339Nano),
	}
	if err := target.AttachHigherOrderAnswer(ans); err != nil {
		return domain.SessionSnapshot{}, err
	}
	target.Status = domain.QaStatusAnswered
	target.UpdatedAt = time.Now().UTC().Format(time.RFC3339Nano)
	target.RecalculatePriority()
	if err := o.store.SaveQaItem(ctx, *target); err != nil {
		return domain.SessionSnapshot{}, err
	}
	o.publish(session.ID, domain.WsQaUpdate, 0, *target)

	if _, err := o.appendNextEvent(ctx, session, phase, turn); err != nil {
		return domain.SessionSnapshot{}, err
	}
	o.updateTurnState(session.ID, speaker.ID, turn.Summary, turn.Summary)

	rt := o.runtimeFor(session.ID)
	rt.mu.Lock()
	rt.phaseProduced[domain.ArtifactQAAnswers] = true
	rt.mu.Unlock()

	updatedSnap, err := o.store.LoadSessionSnapshot(ctx, session.ID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	hasOpen := false
	for _, item := range updatedSnap.QaItems {
		if item.Status == "" || item.Status == domain.QaStatusOpen {
			hasOpen = true
			break
		}
	}
	if !hasOpen {
		return o.finalizeSession(ctx, updatedSnap)
	}
	return updatedSnap, nil
}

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
	if err := o.store.SaveProceedings(ctx, proc); err != nil {
		return domain.SessionSnapshot{}, err
	}

	session.Proceedings = &proc
	session.Status = domain.StatusCompleted
	session.UpdatedAt = now
	if err := o.store.SaveSession(ctx, session); err != nil {
		return domain.SessionSnapshot{}, err
	}

	o.publish(session.ID, domain.WsProceedings, 0, proc)
	o.publish(session.ID, domain.WsSessionUpdate, 0, session)
	return o.store.LoadSessionSnapshot(ctx, session.ID)
}

// SetControlMode switches between ModeAuto and ModeManualIntervention without losing state.
func (o *Orchestrator) SetControlMode(ctx context.Context, sessionID string, mode domain.ControlMode) (domain.SessionSnapshot, error) {
	if err := o.ensureStore(); err != nil {
		return domain.SessionSnapshot{}, err
	}
	if mode != domain.ModeAuto && mode != domain.ModeManualIntervention {
		return domain.SessionSnapshot{}, errors.New("unsupported control_mode: " + string(mode))
	}
	session, err := o.store.GetSession(ctx, sessionID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	session.ControlMode = mode
	session.UpdatedAt = time.Now().UTC()
	if err := o.store.SaveSession(ctx, session); err != nil {
		return domain.SessionSnapshot{}, err
	}
	o.publish(sessionID, domain.WsSessionUpdate, 0, session)
	if mode == domain.ModeAuto && session.Status == domain.StatusRunning {
		o.ensureAutoLoop(sessionID)
		o.wakeAutoLoop(sessionID)
	}
	return o.store.LoadSessionSnapshot(ctx, sessionID)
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
	phase := session.Blueprint.Phases[session.CurrentPhaseIndex]
	rt := o.runtimeFor(sessionID)

	switch iv.Kind {
	case domain.InterventionPause:
		session.Status = domain.StatusPaused
		session.UpdatedAt = time.Now().UTC()
		if err := o.store.SaveSession(ctx, session); err != nil {
			return domain.SessionSnapshot{}, err
		}
		o.publish(sessionID, domain.WsSessionUpdate, 0, session)

	case domain.InterventionResume:
		if session.Status != domain.StatusCompleted {
			session.Status = domain.StatusRunning
			session.UpdatedAt = time.Now().UTC()
			if err := o.store.SaveSession(ctx, session); err != nil {
				return domain.SessionSnapshot{}, err
			}
			o.publish(sessionID, domain.WsSessionUpdate, 0, session)
			if session.ControlMode == domain.ModeAuto {
				o.ensureAutoLoop(sessionID)
				o.wakeAutoLoop(sessionID)
			}
		}

	case domain.InterventionSelectSpeaker, domain.InterventionDirectRebuttal:
		if strings.TrimSpace(iv.TargetID) == "" {
			return domain.SessionSnapshot{}, errors.New("target_id is required for speaker nomination")
		}
		if _, ok := findParticipantByID(session.Participants, iv.TargetID); !ok {
			return domain.SessionSnapshot{}, fmt.Errorf("unknown participant target_id: %s", iv.TargetID)
		}
		rt.mu.Lock()
		cp := iv
		rt.pendingIntervention = &cp
		rt.mu.Unlock()

	case domain.InterventionInjectIssue:
		title := firstNonEmpty(iv.Content, "사용자 주입 쟁점")
		summary := domain.IssueSummary{
			ID:            o.nextID("sum"),
			SessionID:     sessionID,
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
			return domain.SessionSnapshot{}, err
		}
		_, err := o.appendNextEvent(ctx, session, phase, domain.SpeechTurn{
			SpeakerID: "user",
			Act:       domain.ActQuestion,
			Summary:   title,
			Body:      title,
			IssueIDs:  []string{summary.Issues[0].ID},
		})
		if err != nil {
			return domain.SessionSnapshot{}, err
		}

	case domain.InterventionSummonGuest:
		guestID := firstNonEmpty(iv.TargetID, o.nextID("guest"))
		name := "초청 패널"
		lens := "외부 비판적 관점"
		dom := "cross-domain"
		if iv.Payload != nil {
			if v, ok := iv.Payload["name"].(string); ok && strings.TrimSpace(v) != "" {
				name = v
			}
			if v, ok := iv.Payload["lens"].(string); ok && strings.TrimSpace(v) != "" {
				lens = v
			}
			if v, ok := iv.Payload["domain"].(string); ok && strings.TrimSpace(v) != "" {
				dom = v
			}
		}
		guest := domain.Participant{
			ID:   guestID,
			Name: name,
			Role: domain.RoleGuestPanelist,
			Perspective: domain.Perspective{
				Domain:           dom,
				Lens:             lens,
				Stance:           firstNonEmpty(iv.Content, "counterpoint"),
				ProvocationLevel: 70,
			},
		}
		session.Participants = append(session.Participants, guest)
		session.UpdatedAt = time.Now().UTC()
		if err := o.store.SaveSession(ctx, session); err != nil {
			return domain.SessionSnapshot{}, err
		}
		o.publish(sessionID, domain.WsSessionUpdate, 0, session)

	case domain.InterventionAdjustTone:
		for i := range session.Participants {
			p := &session.Participants[i]
			if p.Role == domain.RolePresenter || p.Role == domain.RoleGuestPanelist {
				if iv.TargetID == "" || p.ID == iv.TargetID {
					next := p.Perspective.ProvocationLevel + iv.ToneOffset
					if next < 0 {
						next = 0
					}
					if next > 100 {
						next = 100
					}
					p.Perspective.ProvocationLevel = next
				}
			}
		}
		session.UpdatedAt = time.Now().UTC()
		if err := o.store.SaveSession(ctx, session); err != nil {
			return domain.SessionSnapshot{}, err
		}
		o.publish(sessionID, domain.WsSessionUpdate, 0, session)

	case domain.InterventionInsertPhase:
		spec := domain.PhaseSpec{
			ID:               o.nextID("phase"),
			Stage:            domain.StagePresentation,
			Title:            "보충 발표",
			Purpose:          "추가 쟁점 검증을 위한 동적 삽입 라운드",
			ExecutionMode:    domain.ExecBlindParallel,
			RequiredArtifact: domain.ArtifactPresentationEvidence,
			AllowDynamicNext: true,
		}
		if iv.Payload != nil {
			if v, ok := iv.Payload["id"].(string); ok && strings.TrimSpace(v) != "" {
				spec.ID = v
			}
			if v, ok := iv.Payload["title"].(string); ok && strings.TrimSpace(v) != "" {
				spec.Title = v
			}
			if v, ok := iv.Payload["stage"].(string); ok && strings.TrimSpace(v) != "" {
				spec.Stage = domain.Stage(v)
			}
			if v, ok := iv.Payload["purpose"].(string); ok && strings.TrimSpace(v) != "" {
				spec.Purpose = v
			}
		}
		nextBP, err := session.Blueprint.InsertPhase(session.CurrentPhaseIndex, spec)
		if err != nil {
			return domain.SessionSnapshot{}, err
		}
		session.Blueprint = nextBP
		session.UpdatedAt = time.Now().UTC()
		if err := o.store.SaveSession(ctx, session); err != nil {
			return domain.SessionSnapshot{}, err
		}
		o.publish(sessionID, domain.WsSessionUpdate, 0, session)

	case domain.InterventionAdvancePhase:
		if err := o.advancePhaseLocked(ctx, &session, true); err != nil {
			return domain.SessionSnapshot{}, err
		}

	case domain.InterventionUserSpeech:
		body := strings.TrimSpace(iv.Content)
		if body == "" {
			return domain.SessionSnapshot{}, errors.New("user_speech requires content")
		}
		act := domain.ActClaim
		if strings.HasSuffix(body, "?") {
			act = domain.ActQuestion
		}
		if _, err := o.appendNextEvent(ctx, session, phase, domain.SpeechTurn{
			SpeakerID: "user",
			Act:       act,
			Summary:   truncateChars(body, 120),
			Body:      body,
			TargetID:  iv.TargetID,
		}); err != nil {
			return domain.SessionSnapshot{}, err
		}
	}

	return o.store.LoadSessionSnapshot(ctx, sessionID)
}

// SubmitQaItem creates and persists a new Q&A board item.
func (o *Orchestrator) SubmitQaItem(ctx context.Context, sessionID string, item domain.QaBoardItem) (domain.QaBoardItem, error) {
	if err := o.ensureStore(); err != nil {
		return domain.QaBoardItem{}, err
	}
	now := time.Now().UTC().Format(time.RFC3339Nano)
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
	if err := item.Validate(); err != nil {
		return domain.QaBoardItem{}, err
	}
	if err := o.store.SaveQaItem(ctx, item); err != nil {
		return domain.QaBoardItem{}, err
	}
	o.publish(sessionID, domain.WsQaUpdate, 0, item)
	return item, nil
}

// AddQaContribution appends an audience experience/alternative/convention/belief/heuristic to a Q&A item.
func (o *Orchestrator) AddQaContribution(ctx context.Context, sessionID, qaItemID string, contrib domain.AudienceContribution) error {
	if err := o.ensureStore(); err != nil {
		return err
	}
	if contrib.ID == "" {
		contrib.ID = o.nextID("contrib")
	}
	if contrib.CreatedAt == "" {
		contrib.CreatedAt = time.Now().UTC().Format(time.RFC3339Nano)
	}
	if err := o.store.AddQaContribution(ctx, sessionID, qaItemID, contrib); err != nil {
		return err
	}
	if snap, err := o.store.LoadSessionSnapshot(ctx, sessionID); err == nil {
		for _, item := range snap.QaItems {
			if item.ID == qaItemID {
				o.publish(sessionID, domain.WsQaUpdate, 0, item)
				return nil
			}
		}
	}
	return nil
}

// UpvoteQaItem records a vote on a Q&A item and returns the updated upvote total.
func (o *Orchestrator) UpvoteQaItem(ctx context.Context, sessionID, qaItemID, voterID string, delta int) (int, error) {
	if err := o.ensureStore(); err != nil {
		return 0, err
	}
	rec := domain.QaUpvoteRecord{
		ID:        o.nextID("vote"),
		SessionID: sessionID,
		QaItemID:  qaItemID,
		VoterID:   voterID,
		Delta:     delta,
		CreatedAt: time.Now().UTC(),
	}
	total, err := o.store.RecordQaUpvote(ctx, rec)
	if err != nil {
		return 0, err
	}
	if snap, err := o.store.LoadSessionSnapshot(ctx, sessionID); err == nil {
		for _, item := range snap.QaItems {
			if item.ID == qaItemID {
				o.publish(sessionID, domain.WsQaUpdate, 0, item)
				return total, nil
			}
		}
	}
	return total, nil
}

// MergeQaItems folds sourceID into targetID without losing contributions or upvotes (FORUM-002).
func (o *Orchestrator) MergeQaItems(ctx context.Context, sessionID, targetID, sourceID string) (domain.QaBoardItem, error) {
	if err := o.ensureStore(); err != nil {
		return domain.QaBoardItem{}, err
	}
	snap, err := o.store.LoadSessionSnapshot(ctx, sessionID)
	if err != nil {
		return domain.QaBoardItem{}, err
	}
	var target, source *domain.QaBoardItem
	for i := range snap.QaItems {
		switch snap.QaItems[i].ID {
		case targetID:
			target = &snap.QaItems[i]
		case sourceID:
			source = &snap.QaItems[i]
		}
	}
	if target == nil || source == nil {
		return domain.QaBoardItem{}, domain.ErrNotFound
	}
	if err := target.MergeFrom(*source); err != nil {
		return domain.QaBoardItem{}, err
	}
	now := time.Now().UTC().Format(time.RFC3339Nano)
	target.UpdatedAt = now
	source.Status = domain.QaStatusMerged
	source.UpdatedAt = now

	if err := o.store.SaveQaItem(ctx, *target); err != nil {
		return domain.QaBoardItem{}, err
	}
	if err := o.store.SaveQaItem(ctx, *source); err != nil {
		return domain.QaBoardItem{}, err
	}
	o.publish(sessionID, domain.WsQaUpdate, 0, *target)
	return *target, nil
}

// DeferQaItem marks a Q&A item as deferred.
func (o *Orchestrator) DeferQaItem(ctx context.Context, sessionID, qaItemID string) (domain.QaBoardItem, error) {
	if err := o.ensureStore(); err != nil {
		return domain.QaBoardItem{}, err
	}
	snap, err := o.store.LoadSessionSnapshot(ctx, sessionID)
	if err != nil {
		return domain.QaBoardItem{}, err
	}
	for i := range snap.QaItems {
		if snap.QaItems[i].ID == qaItemID {
			item := snap.QaItems[i]
			item.Status = domain.QaStatusDeferred
			item.UpdatedAt = time.Now().UTC().Format(time.RFC3339Nano)
			if err := o.store.SaveQaItem(ctx, item); err != nil {
				return domain.QaBoardItem{}, err
			}
			o.publish(sessionID, domain.WsQaUpdate, 0, item)
			return item, nil
		}
	}
	return domain.QaBoardItem{}, domain.ErrNotFound
}

// AnswerQaItem attaches a HigherOrderAnswer to a Q&A item and marks it answered.
func (o *Orchestrator) AnswerQaItem(ctx context.Context, sessionID, qaItemID string, ans domain.HigherOrderAnswer) (domain.QaBoardItem, error) {
	if err := o.ensureStore(); err != nil {
		return domain.QaBoardItem{}, err
	}
	snap, err := o.store.LoadSessionSnapshot(ctx, sessionID)
	if err != nil {
		return domain.QaBoardItem{}, err
	}
	for i := range snap.QaItems {
		if snap.QaItems[i].ID == qaItemID {
			item := snap.QaItems[i]
			if ans.AnsweredAt == "" {
				ans.AnsweredAt = time.Now().UTC().Format(time.RFC3339Nano)
			}
			if err := item.AttachHigherOrderAnswer(ans); err != nil {
				return domain.QaBoardItem{}, err
			}
			item.Status = domain.QaStatusAnswered
			item.UpdatedAt = ans.AnsweredAt
			item.RecalculatePriority()
			if err := o.store.SaveQaItem(ctx, item); err != nil {
				return domain.QaBoardItem{}, err
			}
			o.publish(sessionID, domain.WsQaUpdate, 0, item)
			return item, nil
		}
	}
	return domain.QaBoardItem{}, domain.ErrNotFound
}

// CreateSpinOff launches a follow-up forum session inheriting source participants (FORUM-003).
func (o *Orchestrator) CreateSpinOff(ctx context.Context, sourceSessionID, seedTopic string) (domain.SessionSnapshot, error) {
	if err := o.ensureStore(); err != nil {
		return domain.SessionSnapshot{}, err
	}
	snap, err := o.store.LoadSessionSnapshot(ctx, sourceSessionID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	topic := strings.TrimSpace(seedTopic)
	if topic == "" && snap.Proceedings != nil && len(snap.Proceedings.SpinOffSeedTopic) > 0 {
		topic = snap.Proceedings.SpinOffSeedTopic[0]
	}
	if topic == "" {
		topic = snap.Session.Topic + " (후속 포럼)"
	}
	return o.CreateSession(ctx, CreateSessionInput{
		Topic:        topic,
		Blueprint:    domain.DefaultStandardForumBlueprint(),
		Participants: snap.Session.Participants,
		ControlMode:  snap.Session.ControlMode,
		VenueTheme:   snap.Session.VenueTheme,
	})
}

// GetSnapshot loads the complete persisted SessionSnapshot.
func (o *Orchestrator) GetSnapshot(ctx context.Context, sessionID string) (domain.SessionSnapshot, error) {
	if err := o.ensureStore(); err != nil {
		return domain.SessionSnapshot{}, err
	}
	return o.store.LoadSessionSnapshot(ctx, sessionID)
}

// ListSessions returns all persisted forum sessions.
func (o *Orchestrator) ListSessions(ctx context.Context) ([]domain.ForumSession, error) {
	if err := o.ensureStore(); err != nil {
		return nil, err
	}
	return o.store.ListSessions(ctx)
}

// GetProceedingsMarkdown returns the Korean Markdown export for a session's proceedings.
func (o *Orchestrator) GetProceedingsMarkdown(ctx context.Context, sessionID string) (string, error) {
	if err := o.ensureStore(); err != nil {
		return "", err
	}
	snap, err := o.store.LoadSessionSnapshot(ctx, sessionID)
	if err != nil {
		return "", err
	}
	if snap.Proceedings == nil {
		return "", domain.ErrNotFound
	}
	return snap.Proceedings.ToMarkdown(), nil
}

func findSpeakerByRoles(participants []domain.Participant, roles ...domain.ParticipantRole) domain.Participant {
	for _, role := range roles {
		for _, p := range participants {
			if p.Role == role {
				return p
			}
		}
	}
	return participants[0]
}

func findParticipantByID(participants []domain.Participant, id string) (domain.Participant, bool) {
	for _, p := range participants {
		if p.ID == id {
			return p, true
		}
	}
	return domain.Participant{}, false
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}
