package app

import (
	"context"
	"errors"
	"fmt"

	"ai-forum/internal/domain"
)

// ErrStillSubscribed keeps a deleted account from being charged.
//
//nolint:staticcheck // ST1005: 사용자에게 그대로 보이는 한국어 문장이라 마침표로 끝난다.
var ErrStillSubscribed = errors.New("구독 중에는 계정을 삭제할 수 없어요. 먼저 구독을 해지해 주세요.")

// OwnedWork is work that may be running, so it has to stop before its rows go.
type OwnedWork interface {
	DeleteAll(ctx context.Context, ownerID string) error
}

// AccountRemoval deletes an account and everything it owns (FORUM-011).
type AccountRemoval struct {
	store domain.AccountDeleter
	after func()
	work  []OwnedWork
}

// NewAccountRemoval constructs an AccountRemoval that stops the given work first and calls
// after once an account is gone.
func NewAccountRemoval(store domain.AccountDeleter, after func(), work ...OwnedWork) *AccountRemoval {
	return &AccountRemoval{store: store, after: after, work: work}
}

// Remove deletes the account. After a failure the account is still there, so it can be repeated.
func (r *AccountRemoval) Remove(ctx context.Context, account domain.Account) error {
	if account.Plan != domain.PlanFree {
		return ErrStillSubscribed
	}
	for _, work := range r.work {
		if err := work.DeleteAll(ctx, account.ID); err != nil {
			return fmt.Errorf("stop owned work: %w", err)
		}
	}
	if err := r.store.DeleteAccount(ctx, account.ID); err != nil {
		return err
	}
	r.after()
	return nil
}

// deleteEach deletes what is listed. Something already gone is what the caller wanted.
func deleteEach(spaces []domain.Space, del func(id string) error) error {
	for _, space := range spaces {
		if err := del(space.ID); err != nil && !errors.Is(err, domain.ErrNotFound) {
			return err
		}
	}
	return nil
}
