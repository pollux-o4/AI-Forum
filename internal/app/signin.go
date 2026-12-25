package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"fmt"
)

// ErrNotKept refuses to sign out of an account that nothing could bring back.
//
//nolint:staticcheck // ST1005: 사용자에게 그대로 보이는 한국어 문장이라 마침표로 끝난다.
var ErrNotKept = errors.New("먼저 계정을 저장해 주세요. 지금 로그아웃하면 복구할 수 없어요.")

// SignIn keeps the current account under the identity, or opens the account that already has it.
// The returned key is new, so a key planted in this browser before signing in is worth nothing after.
func (a *Accounts) SignIn(ctx context.Context, current domain.Account, id domain.Identity) (domain.Account, string, error) {
	if id.Subject == "" {
		return domain.Account{}, "", errors.New("identity has no subject")
	}
	account, err := a.store.AdoptIdentity(ctx, current.ID, id, a.now().UTC())
	if err != nil {
		return domain.Account{}, "", fmt.Errorf("adopt identity: %w", err)
	}
	key, err := a.NewKey(ctx, account.ID)
	return account, key, err
}

// CanSignOut reports whether the account could be opened again afterwards.
func (a *Accounts) CanSignOut(account domain.Account) error {
	if !account.Kept {
		return ErrNotKept
	}
	return nil
}
