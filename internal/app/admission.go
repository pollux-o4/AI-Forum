package app

import (
	"context"
	"crypto/rand"
	"errors"

	"ai-forum/internal/domain"
)

// One paid-for forum is bounded twice: by its speeches, and by every model call made for them,
// so calls that fail or say nothing cannot be repeated without end.
const (
	maxHostedTurns = 60
	maxHostedCalls = 2 * maxHostedTurns
)

// CallMeter counts model calls per forum. CountCall refuses, without counting, once limit is reached.
type CallMeter interface {
	CountCall(ctx context.Context, sessionID string, limit int) (allowed bool, err error)
}

// ErrForumFull reports that a hosted forum reached its speech limit.
//
//nolint:staticcheck // ST1005: 사용자에게 그대로 보이는 한국어 문장이라 마침표로 끝난다.
var ErrForumFull = errors.New("이 포럼에서 나눌 수 있는 발언을 모두 마쳤습니다. 새 포럼에서 이어 가세요.")

// admit is the only way into generating speeches: it charges a hosted forum once, when it first
// starts, and keeps it within its speech limit (FORUM-006). A draft forum becomes running.
func (o *Orchestrator) admit(ctx context.Context, snap domain.SessionSnapshot) (domain.ForumSession, error) {
	session := snap.Session
	if session.Engine.Hosted() {
		if len(snap.StageEvents) >= maxHostedTurns {
			return session, ErrForumFull
		}
		if session.Status == domain.StatusDraft && o.ledger != nil {
			// 같은 포럼은 장부에서 한 번만 차감되므로, 동시에 시작해도 두 번 내지 않는다.
			if err := o.ledger.Spend(ctx, session.OwnerID, session.ID, domain.ForumCredits); err != nil {
				return session, err
			}
		}
	}
	if session.Status != domain.StatusDraft {
		return session, nil
	}
	return o.mutateSession(ctx, session.ID, func(s *domain.ForumSession) error {
		if s.Status == domain.StatusDraft {
			s.Status = domain.StatusRunning
		}
		return nil
	})
}

func randomID(prefix string) string { return prefix + "-" + rand.Text() }
