package app

import (
	"context"
	"errors"
	"fmt"
	"log"
	"time"

	"ai-forum/internal/domain"
)

const identityRemovalInterval = 10 * time.Minute

// IdentityRemoval deletes the people of deleted accounts at the sign-in provider (FORUM-011). The queue
// is in the store, so a provider that is down or a restart only delays it.
type IdentityRemoval struct {
	queue    domain.IdentityRemovalQueue
	provider domain.IdentityRemover
	wake     chan struct{}
}

// NewIdentityRemoval constructs an IdentityRemoval.
func NewIdentityRemoval(queue domain.IdentityRemovalQueue, provider domain.IdentityRemover) *IdentityRemoval {
	return &IdentityRemoval{queue: queue, provider: provider, wake: make(chan struct{}, 1)}
}

// Wake asks for a pass now, without waiting for it.
func (r *IdentityRemoval) Wake() {
	select {
	case r.wake <- struct{}{}:
	default:
	}
}

// Run passes over the queue at the start, on Wake and at intervals until ctx ends.
func (r *IdentityRemoval) Run(ctx context.Context) {
	tick := time.NewTicker(identityRemovalInterval)
	defer tick.Stop()
	for {
		if err := r.Pass(ctx); err != nil && ctx.Err() == nil {
			log.Printf("remove identities, will retry: %v", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-r.wake:
		case <-tick.C:
		}
	}
}

// Pass tries everything that waits. One failure does not hold up the others.
func (r *IdentityRemoval) Pass(ctx context.Context) error {
	subjects, err := r.queue.PendingRemovals(ctx)
	if err != nil {
		return err
	}
	var failed []error
	for _, subject := range subjects {
		if err := r.remove(ctx, subject); err != nil {
			failed = append(failed, err)
		}
	}
	return errors.Join(failed...)
}

// remove marks the removal just before the step that cannot be undone. Until then the person may sign
// in again and keep the identity; after it, a sign-in waits so that no account hangs on a deleted one.
func (r *IdentityRemoval) remove(ctx context.Context, subject string) error {
	if err := r.provider.Disconnect(ctx, subject); err != nil {
		return fmt.Errorf("disconnect: %w", err)
	}
	wanted, err := r.queue.StartRemoval(ctx, subject)
	if err != nil || !wanted {
		return err
	}
	if err := r.provider.DeleteUser(ctx, subject); err != nil {
		return fmt.Errorf("delete user: %w", err)
	}
	return r.queue.FinishRemoval(ctx, subject)
}
