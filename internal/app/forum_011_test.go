package app_test

import (
	"context"
	"errors"
	"path/filepath"
	"testing"

	"ai-forum/internal/adapters/mock"
	"ai-forum/internal/adapters/sqlite"
	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

// 검증: FORUM-011.
func TestForum011DeleteAccount(t *testing.T) {
	app.RunFeature(t, "FORUM-011--delete-account.md", func(t *testing.T) app.Steps {
		ctx := context.Background()
		store, err := sqlite.Open(filepath.Join(t.TempDir(), "forum.db"))
		must(t, err)
		t.Cleanup(func() { _ = store.Close() })
		orch := app.NewOrchestrator(store, mock.NewDriver(), app.DefaultChoreographyTranslator{}, nil)
		t.Cleanup(orch.StopAutoLoops)
		accounts, rooms := app.NewAccounts(store, nil), app.NewRooms(store, nil)
		lobby := app.NewLobby(orch, rooms)
		removal := app.NewAccountRemoval(store, orch, rooms)

		var account domain.Account
		var key, forumID string
		var removeErr error
		signIn := func(name string) {
			fresh, _, err := accounts.Open(ctx)
			must(t, err)
			account, key, err = accounts.SignIn(ctx, fresh, domain.Identity{Subject: name, Email: name + "@example.com"})
			must(t, err)
		}
		return app.Steps{
			"{}로 로그인한 계정에 방 {}과 포럼 {}이 있다": func(a []string) {
				signIn(a[0])
				_, err := rooms.Create(ctx, account.ID, a[1])
				must(t, err)
				snap, err := orch.CreateSession(ctx, app.CreateSessionInput{Topic: a[2], OwnerID: account.ID, Participants: mock.BuildLineupForTopic(a[2])})
				must(t, err)
				forumID = snap.Session.ID
			},
			"유료 이용권을 구독 중이다": func([]string) {
				must(t, store.ChangePlan(ctx, domain.PlanChange{AccountID: account.ID, SubscriptionRef: "sub", Plan: domain.PlanPro}))
				account, err = accounts.Find(ctx, key)
				must(t, err)
			},
			"계정을 삭제한다": func([]string) { removeErr = removal.Remove(ctx, account) },
			"쓰던 열쇠로 계정을 열 수 없다": func([]string) {
				must(t, removeErr)
				if _, err := accounts.Find(ctx, key); !errors.Is(err, domain.ErrNotFound) {
					t.Fatalf("want ErrNotFound, got %v", err)
				}
			},
			"포럼 {}을 열 수 없다": func([]string) {
				if _, err := orch.OwnerOf(ctx, forumID); !errors.Is(err, domain.ErrNotFound) {
					t.Fatalf("want ErrNotFound, got %v", err)
				}
			},
			"{}로 다시 로그인하면 아무것도 없다": func(a []string) {
				signIn(a[0])
				if spaces, err := lobby.Spaces(ctx, account.ID); err != nil || len(spaces) != 0 {
					t.Fatalf("want an empty account, got %v %v", spaces, err)
				}
			},
			"구독을 먼저 해지하라고 알린다": func([]string) {
				if !errors.Is(removeErr, app.ErrStillSubscribed) {
					t.Fatalf("want ErrStillSubscribed, got %v", removeErr)
				}
			},
			"방 {}이 남아 있다": func(a []string) {
				list, err := rooms.List(ctx, account.ID)
				must(t, err)
				if len(list) != 1 || list[0].Title != a[0] {
					t.Fatalf("want room %s, got %v", a[0], list)
				}
			},
		}
	})
}
