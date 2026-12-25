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

var errDown = errors.New("provider is down")

// fakeRemover knows people by name; a set error is what that step answers.
type fakeRemover struct {
	people             map[string]bool
	disconnect, remove error
}

func (f *fakeRemover) Disconnect(context.Context, string) error { return f.disconnect }

func (f *fakeRemover) DeleteUser(_ context.Context, name string) error {
	if f.remove == nil {
		delete(f.people, name)
	}
	return f.remove
}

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
		provider := &fakeRemover{people: map[string]bool{}}
		identities := app.NewIdentityRemoval(store, provider)
		// 실제로는 뒤에서 돈다. 여기서는 순서를 정하려고 바로 돌린다.
		pass := func() { _ = identities.Pass(ctx) }
		removal := app.NewAccountRemoval(store, pass, orch, rooms)

		var account domain.Account
		var key, forumID string
		var removeErr error
		signIn := func(name string) {
			fresh, _, err := accounts.Open(ctx)
			must(t, err)
			provider.people[name] = true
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
			"로그인 제공자가 응답하지 않는다": func([]string) { provider.disconnect = errDown },
			"로그인 제공자가 지우다가 멈춘다": func([]string) { provider.remove = errDown },
			"로그인 제공자가 다시 응답한다": func([]string) {
				provider.disconnect, provider.remove = nil, nil
				must(t, identities.Pass(ctx))
			},
			"로그인 제공자에 {}가 없다": func(a []string) {
				if provider.people[a[0]] {
					t.Fatalf("%s must be deleted", a[0])
				}
			},
			"로그인 제공자에 {}가 있다": func(a []string) {
				if !provider.people[a[0]] {
					t.Fatalf("%s came back and must stay", a[0])
				}
			},
			"{}로 로그인할 수 없다": func(a []string) {
				fresh, _, err := accounts.Open(ctx)
				must(t, err)
				if _, _, err := accounts.SignIn(ctx, fresh, domain.Identity{Subject: a[0]}); !errors.Is(err, domain.ErrIdentityLeaving) {
					t.Fatalf("want ErrIdentityLeaving, got %v", err)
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
