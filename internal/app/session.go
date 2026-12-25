package app

import (
	"ai-forum/internal/domain"
	"cmp"
	"context"
	"errors"
	"slices"
	"strings"
	"time"
)

// CreateSession validates participant diversity, initializes the blueprint and initial records,
// persists them, and broadcasts WsSnapshot.
func (o *Orchestrator) CreateSession(ctx context.Context, input CreateSessionInput) (domain.SessionSnapshot, error) {
	if err := o.ensureStore(); err != nil {
		return domain.SessionSnapshot{}, err
	}
	topic, err := cleanTopic(input.Topic)
	if err != nil {
		return domain.SessionSnapshot{}, err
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
		sessionID = randomID("session") // 주소를 아는 사람만 볼 수 있으므로 짐작할 수 없어야 한다.
	}
	now := time.Now().UTC()

	session := domain.ForumSession{
		ID:                sessionID,
		OwnerID:           input.OwnerID,
		Engine:            cmp.Or(input.Engine, domain.EngineDemo),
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

	if len(input.SeedQaItems) > 0 {
		items := make([]domain.QaBoardItem, len(input.SeedQaItems))
		nowStr := now.Format(time.RFC3339Nano)
		for i, item := range input.SeedQaItems {
			// 예시 질문은 모든 포럼이 같은 원본에서 온다. 포럼마다 새 id를 준다.
			item.ID = ""
			item.Contributions = slices.Clone(item.Contributions)
			for k := range item.Contributions {
				item.Contributions[k].ID = o.nextID("contrib")
			}
			prepared := o.prepareQaItem(sessionID, item, nowStr)
			if err := prepared.Validate(); err != nil {
				return domain.SessionSnapshot{}, err
			}
			items[i] = prepared
		}
		if err := o.store.SaveQaItems(ctx, items...); err != nil {
			return domain.SessionSnapshot{}, err
		}
	}

	snap, err := o.store.LoadSessionSnapshot(ctx, sessionID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	o.publish(sessionID, domain.WsSnapshot, 0, snap)
	return snap, nil
}

// StartSession transitions the session to StatusRunning and starts the event-driven auto loop if in ModeAuto.
func (o *Orchestrator) StartSession(ctx context.Context, sessionID string) (domain.SessionSnapshot, error) {
	if err := o.ensureStore(); err != nil {
		return domain.SessionSnapshot{}, err
	}
	snap, err := o.store.LoadSessionSnapshot(ctx, sessionID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	if _, err := o.admit(ctx, snap); err != nil {
		return domain.SessionSnapshot{}, err
	}
	session, err := o.mutateSession(ctx, sessionID, func(s *domain.ForumSession) error {
		if s.Status != domain.StatusCompleted {
			s.Status = domain.StatusRunning
		}
		return nil
	})
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	if session.Status == domain.StatusRunning && session.ControlMode == domain.ModeAuto {
		o.ensureAutoLoop(sessionID)
		o.wakeAutoLoop(sessionID)
	}
	return o.store.LoadSessionSnapshot(ctx, sessionID)
}

// SetControlMode switches between ModeAuto and ModeManualIntervention without losing state.
func (o *Orchestrator) SetControlMode(ctx context.Context, sessionID string, mode domain.ControlMode) (domain.SessionSnapshot, error) {
	if err := o.ensureStore(); err != nil {
		return domain.SessionSnapshot{}, err
	}
	if mode != domain.ModeAuto && mode != domain.ModeManualIntervention {
		return domain.SessionSnapshot{}, errors.New("unsupported control_mode: " + string(mode))
	}
	session, err := o.mutateSession(ctx, sessionID, func(s *domain.ForumSession) error {
		s.ControlMode = mode
		return nil
	})
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	if mode == domain.ModeAuto && session.Status == domain.StatusRunning {
		o.ensureAutoLoop(sessionID)
		o.wakeAutoLoop(sessionID)
	}
	return o.store.LoadSessionSnapshot(ctx, sessionID)
}

// OwnerOf returns the account that opened the forum, without loading the forum's history.
func (o *Orchestrator) OwnerOf(ctx context.Context, sessionID string) (string, error) {
	if err := o.ensureStore(); err != nil {
		return "", err
	}
	session, err := o.store.GetSession(ctx, sessionID)
	return session.OwnerID, err
}

// FollowUp says what the next forum is about and how the last decision turned out. Both may be empty.
type FollowUp struct {
	Topic   string
	Outcome string
}

const (
	followUpMark    = " (이어서)"
	maxOutcomeRunes = 300
)

// CreateSpinOff opens a follow-up forum that starts from what the source forum worked out (FORUM-012).
func (o *Orchestrator) CreateSpinOff(ctx context.Context, sourceSessionID string, next FollowUp) (domain.SessionSnapshot, error) {
	if err := o.ensureStore(); err != nil {
		return domain.SessionSnapshot{}, err
	}
	snap, err := o.store.LoadSessionSnapshot(ctx, sourceSessionID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	topic := strings.TrimSpace(next.Topic)
	if topic == "" {
		topic = strings.TrimSuffix(snap.Session.Topic, followUpMark) + followUpMark
	}
	carried := domain.Carried{
		SessionID: snap.Session.ID,
		Topic:     snap.Session.Topic,
		Outcome:   truncateChars(next.Outcome, maxOutcomeRunes),
		Points:    snap.Points.Carry(),
	}
	if snap.Proceedings != nil {
		// 이전 형식의 회의록은 발언에 쟁점이 없고 회의록에만 있다.
		if len(carried.Points) == 0 {
			carried.Points = snap.Proceedings.Points.Carry()
		}
		if d := snap.Proceedings.Decision; d != nil {
			carried.Chosen = d.Recommended().Title
		}
	}
	return o.CreateSession(ctx, CreateSessionInput{
		OwnerID:      snap.Session.OwnerID,
		Engine:       snap.Session.Engine,
		Topic:        topic,
		Blueprint:    domain.DefaultStandardForumBlueprint(),
		Participants: snap.Session.Participants,
		ControlMode:  snap.Session.ControlMode,
		VenueTheme:   snap.Session.VenueTheme,
		InitialFrame: &domain.DiscussionFrame{
			FramedBy: domain.FrameByUser, CoreQuestions: []string{topic}, Carried: &carried,
		},
	})
}

// GetSnapshot loads the complete persisted SessionSnapshot.
func (o *Orchestrator) GetSnapshot(ctx context.Context, sessionID string) (domain.SessionSnapshot, error) {
	if err := o.ensureStore(); err != nil {
		return domain.SessionSnapshot{}, err
	}
	return o.store.LoadSessionSnapshot(ctx, sessionID)
}

// Spaces lists the account's forums for the lobby.
func (o *Orchestrator) Spaces(ctx context.Context, ownerID string) ([]domain.Space, error) {
	if err := o.ensureStore(); err != nil {
		return nil, err
	}
	return o.store.SessionSpaces(ctx, ownerID)
}

// Delete stops auto mode and removes a forum without waiting for an in-flight speech.
func (o *Orchestrator) Delete(ctx context.Context, sessionID string) error {
	if err := o.ensureStore(); err != nil {
		return err
	}
	rt := o.runtimeFor(sessionID)
	rt.mu.Lock()
	if rt.autoCancel != nil {
		rt.autoCancel()
		rt.autoCancel = nil
	}
	rt.mu.Unlock()
	rt.dropWork()

	rt.sessionMu.Lock()
	err := o.store.DeleteSession(ctx, sessionID)
	rt.sessionMu.Unlock()
	if err != nil {
		return err
	}

	o.mu.Lock()
	if o.runtimes[sessionID] == rt {
		delete(o.runtimes, sessionID)
	}
	o.mu.Unlock()
	return nil
}

// DeleteAll removes every forum of the account.
func (o *Orchestrator) DeleteAll(ctx context.Context, ownerID string) error {
	spaces, err := o.Spaces(ctx, ownerID)
	if err != nil {
		return err
	}
	return deleteEach(spaces, func(id string) error { return o.Delete(ctx, id) })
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
