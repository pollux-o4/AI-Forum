package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"log"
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
						if !errors.Is(err, context.Canceled) {
							log.Printf("auto mode stopped for %s: %v", sessionID, err)
							o.publish(sessionID, domain.WsError, 0, map[string]string{"error": "발언을 만들지 못해 잠시 멈췄습니다. 자동 진행을 껐다 켜면 이어집니다."})
						}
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
