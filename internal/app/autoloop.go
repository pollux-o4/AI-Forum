package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"log"
	"time"
	"unicode/utf8"
)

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
				o.autoPlay(loopCtx, sessionID)
			}
		}
	}()
}

// autoPlay speaks turn after turn until the forum stops, leaving time to read each speech (FORUM-001).
func (o *Orchestrator) autoPlay(ctx context.Context, sessionID string) {
	for ctx.Err() == nil {
		sess, err := o.store.GetSession(ctx, sessionID)
		if err != nil || !playsAlone(sess) {
			return
		}
		snap, err := o.StepNext(ctx, sessionID)
		if err != nil {
			if !errors.Is(err, context.Canceled) {
				log.Printf("auto mode stopped for %s: %v", sessionID, err)
				if _, err := o.mutateSession(ctx, sessionID, func(s *domain.ForumSession) error {
					s.Status = domain.StatusPaused
					return nil
				}); err != nil {
					log.Printf("pause %s: %v", sessionID, err)
				}
				o.publish(sessionID, domain.WsError, 0, map[string]string{"error": "발언을 생성하지 못해 일시정지했어요. 재생하면 이어서 진행해요."})
			}
			return
		}
		o.prepare(snap)
		if err := o.letRead(ctx, snap); err != nil {
			return
		}
	}
}

func playsAlone(s domain.ForumSession) bool {
	return s.Status == domain.StatusRunning && s.ControlMode == domain.ModeAuto
}

// letRead waits for the speech on screen, and starts over when another one replaced it meanwhile.
func (o *Orchestrator) letRead(ctx context.Context, snap domain.SessionSnapshot) error {
	session, shown := snap.Session, lastSpeech(snap)
	for o.pace > 0 && playsAlone(session) {
		if err := o.waitFunc(ctx, readingTime(o.pace, shown.Body)); err != nil {
			return err
		}
		newer, err := o.store.ListStageEvents(ctx, session.ID, shown.Seq)
		if err != nil || len(newer) == 0 {
			return err
		}
		shown = newer[len(newer)-1]
		if session, err = o.store.GetSession(ctx, session.ID); err != nil {
			return err
		}
	}
	return nil
}

func lastSpeech(snap domain.SessionSnapshot) domain.StageEvent {
	if n := len(snap.StageEvents); n > 0 {
		return snap.StageEvents[n-1]
	}
	return domain.StageEvent{}
}

// runesPerPace is how many letters are read in one pace: 12 per 0.9s, about 800 a minute.
const runesPerPace = 12

// readingTime grows with the speech, so short lines do not drag and long ones do not run away.
func readingTime(pace time.Duration, speech string) time.Duration {
	return pace + pace*time.Duration(utf8.RuneCountInString(speech))/runesPerPace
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
		rt.dropWork()
	}
}
