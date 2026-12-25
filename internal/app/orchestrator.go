package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// CreateSessionInput holds the parameters required to create a new forum session.
type CreateSessionInput struct {
	ID           string
	OwnerID      string
	Engine       domain.Engine
	Topic        string
	Blueprint    domain.ForumBlueprint
	Participants []domain.Participant
	ControlMode  domain.ControlMode
	VenueTheme   domain.VenueTheme
	InitialFrame *domain.DiscussionFrame
}

type sessionRuntime struct {
	mu        sync.Mutex // guards picked and autoCancel
	stepMu    sync.Mutex // one speech is put on stage at a time
	sessionMu sync.Mutex
	qaMu      sync.Mutex
	seqMu     sync.Mutex

	picked     *domain.Intervention // the speaker the user chose to hear next
	autoCancel context.CancelFunc
	autoWake   chan struct{}

	speeches ahead[domain.SpeechTurn]
	verdicts ahead[domain.Decision]
}

// pending shows the user's pick without using it up.
func (rt *sessionRuntime) pending() *domain.Intervention {
	rt.mu.Lock()
	defer rt.mu.Unlock()
	return rt.picked
}

func (rt *sessionRuntime) takePending() *domain.Intervention {
	rt.mu.Lock()
	defer rt.mu.Unlock()
	picked := rt.picked
	rt.picked = nil
	return picked
}

// restore은 발언 생성이 실패했을 때 지목을 되돌려, 다시 시도하면 이어지게 한다.
func (rt *sessionRuntime) restore(picked *domain.Intervention) {
	rt.mu.Lock()
	defer rt.mu.Unlock()
	if rt.picked == nil {
		rt.picked = picked
	}
}

// dropWork cancels whatever is still being written.
func (rt *sessionRuntime) dropWork() {
	rt.speeches.only()
	rt.verdicts.only()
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

// Audience asks the questions of a scripted forum, once it has heard the debate (FORUM-013).
type Audience interface {
	Questions(topic string) []domain.QaBoardItem
}

func WithAudience(a Audience) OrchestratorOption { return func(o *Orchestrator) { o.audience = a } }

// Concluder compares the options of a finished forum.
type Concluder interface {
	Conclude(ctx context.Context, snap domain.SessionSnapshot) (domain.Decision, error)
}

// WithLedger charges hosted forums when they start (FORUM-006).
func WithLedger(l Ledger) OrchestratorOption { return func(o *Orchestrator) { o.ledger = l } }

// WithConcluder adds a trade-off analysis to the proceedings (DATA-002).
func WithConcluder(c Concluder) OrchestratorOption { return func(o *Orchestrator) { o.concluder = c } }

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

type phaseStep func(context.Context, domain.SessionSnapshot, domain.PhaseSpec) (domain.SessionSnapshot, error)

// Orchestrator drives the event-driven, zero-polling forum lifecycle (FORUM-001..003, COST-001).
type Orchestrator struct {
	store       domain.ForumStore
	driver      domain.AgentDriver
	translator  domain.ChoreographyTranslator
	broadcaster domain.EventBroadcaster
	budget      ContextBudget
	pace        time.Duration
	waitFunc    func(context.Context, time.Duration) error
	ledger      Ledger
	concluder   Concluder
	audience    Audience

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

func (o *Orchestrator) nextID(prefix string) string {
	n := o.idSeq.Add(1)
	return fmt.Sprintf("%s-%d-%d", prefix, time.Now().UTC().UnixNano(), n)
}

func (o *Orchestrator) runtimeFor(sessionID string) *sessionRuntime {
	o.mu.Lock()
	defer o.mu.Unlock()
	rt, ok := o.runtimes[sessionID]
	if !ok {
		rt = &sessionRuntime{autoWake: make(chan struct{}, 1)}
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

func (o *Orchestrator) mutateSession(ctx context.Context, sessionID string, mutate func(*domain.ForumSession) error) (domain.ForumSession, error) {
	rt := o.runtimeFor(sessionID)
	rt.sessionMu.Lock()
	defer rt.sessionMu.Unlock()

	session, err := o.store.GetSession(ctx, sessionID)
	if err != nil {
		return domain.ForumSession{}, err
	}
	before, err := fieldsOf(session)
	if err != nil {
		return domain.ForumSession{}, err
	}
	if err := mutate(&session); err != nil {
		return domain.ForumSession{}, err
	}
	session.UpdatedAt = nextVersion(session.UpdatedAt)
	after, err := fieldsOf(session)
	if err != nil {
		return domain.ForumSession{}, err
	}
	if err := o.store.SaveSession(ctx, session); err != nil {
		return domain.ForumSession{}, err
	}
	o.publish(session.ID, domain.WsSessionUpdate, 0, after.changedSince(before))
	return session, nil
}

// nextVersion은 시계가 뒤로 가도 항상 늘어난다. 화면은 이 값으로 늦게 온 옛 상태를 버린다(DATA-001).
func nextVersion(prev time.Time) time.Time {
	now := time.Now().UTC()
	if !now.After(prev) {
		return prev.Add(time.Nanosecond)
	}
	return now
}

func currentPhase(session domain.ForumSession) (domain.PhaseSpec, error) {
	if session.CurrentPhaseIndex < 0 || session.CurrentPhaseIndex >= len(session.Blueprint.Phases) {
		return domain.PhaseSpec{}, fmt.Errorf("invalid current_phase_index %d for blueprint with %d phases", session.CurrentPhaseIndex, len(session.Blueprint.Phases))
	}
	return session.Blueprint.Phases[session.CurrentPhaseIndex], nil
}

func (o *Orchestrator) phaseSteps() map[domain.Stage]phaseStep {
	return map[domain.Stage]phaseStep{
		domain.StageKeynote:      o.stepKeynote,
		domain.StagePresentation: o.stepPresentation,
		domain.StagePanel:        o.stepPanel,
		domain.StageQA:           o.stepQA,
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
	session, err = o.admit(ctx, snap)
	if errors.Is(err, ErrForumFull) {
		return o.finalizeSession(ctx, snap)
	}
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	snap.Session = session
	if session.Status == domain.StatusPaused || session.Status == domain.StatusCompleted {
		return snap, nil
	}

	next, err := o.speakNext(ctx, rt, snap)
	if !errors.Is(err, ErrForumFull) {
		return next, err
	}
	if snap, err = o.store.LoadSessionSnapshot(ctx, sessionID); err != nil {
		return domain.SessionSnapshot{}, err
	}
	return o.finalizeSession(ctx, snap)
}

func (o *Orchestrator) speakNext(ctx context.Context, rt *sessionRuntime, snap domain.SessionSnapshot) (domain.SessionSnapshot, error) {
	phase, err := currentPhase(snap.Session)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	if picked := rt.takePending(); picked != nil {
		return o.stepNominated(ctx, rt, snap, phase, picked)
	}
	if fn, ok := o.phaseSteps()[phase.Stage]; ok {
		return fn(ctx, snap, phase)
	}
	return o.stepPanel(ctx, snap, phase)
}

// advancePhase moves to the next phase once its artifact exists. A nil produced means the user decided.
func (o *Orchestrator) advancePhase(ctx context.Context, session *domain.ForumSession, produced map[domain.ArtifactKey]bool) error {
	expectedIdx := session.CurrentPhaseIndex
	// Questions come first: if saving them fails, the phase has not moved and the next step retries.
	if next := expectedIdx + 1; next < len(session.Blueprint.Phases) && session.Blueprint.Phases[next].Stage == domain.StageQA {
		if err := o.seatAudience(ctx, *session); err != nil {
			return err
		}
	}
	updated, err := o.mutateSession(ctx, session.ID, func(s *domain.ForumSession) error {
		if s.CurrentPhaseIndex != expectedIdx {
			// Phase already advanced while waiting for the driver; do not advance twice.
			return nil
		}
		nextIdx := s.CurrentPhaseIndex + 1
		if nextIdx >= len(s.Blueprint.Phases) {
			return nil
		}
		if err := s.Blueprint.ValidateAdvance(s.CurrentPhaseIndex, nextIdx, produced, produced == nil); err != nil {
			return err
		}
		s.CurrentPhaseIndex = nextIdx
		s.CurrentStage = s.Blueprint.Phases[nextIdx].Stage
		return nil
	})
	if err != nil {
		return err
	}
	*session = updated
	return nil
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
