package app_test

import (
	"context"
	"path/filepath"
	"testing"

	"ai-forum/internal/adapters/sqlite"
	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

// 검증: FORUM-009, DATA-003. 옮기는 규칙이 저장소의 한 트랜잭션에 있어 실제 저장소로 확인한다.
func TestForum009KeepAccount(t *testing.T) {
	app.RunFeature(t, "FORUM-009--keep-account.md", func(t *testing.T) app.Steps {
		ctx := context.Background()
		store, err := sqlite.Open(filepath.Join(t.TempDir(), "forum.db"))
		must(t, err)
		t.Cleanup(func() { _ = store.Close() })
		accounts, rooms := app.NewAccounts(store, nil), app.NewRooms(store, nil)

		var current domain.Account
		open := func(title string) {
			current, _, err = accounts.Open(ctx)
			must(t, err)
			_, err = rooms.Create(ctx, current.ID, title)
			must(t, err)
		}
		signIn := func(name string) {
			account, key, err := accounts.SignIn(ctx, current, domain.Identity{Subject: name, Email: name + "@example.com"})
			must(t, err)
			current, err = accounts.Find(ctx, key)
			must(t, err)
			if current.ID != account.ID {
				t.Fatal("새 열쇠가 다른 계정을 연다")
			}
		}
		sees := func(title string) bool {
			list, err := rooms.List(ctx, current.ID)
			must(t, err)
			for _, room := range list {
				if room.Title == title {
					return true
				}
			}
			return false
		}
		return app.Steps{
			"로그인하지 않은 계정에 방 {}이 있다":      func(a []string) { open(a[0]) },
			"{}로 로그인한다":                  func(a []string) { signIn(a[0]) },
			"같은 기기에서 {}로 로그인한다":          func(a []string) { signIn(a[0]) },
			"새 기기에서 방 {}를 만들고 {}로 로그인한다": func(a []string) { open(a[0]); signIn(a[1]) },
			"방 {}이 보인다": func(a []string) {
				if !sees(a[0]) {
					t.Fatalf("방 %s이 보이지 않는다", a[0])
				}
			},
			"방 {}이 보이지 않는다": func(a []string) {
				if sees(a[0]) {
					t.Fatalf("다른 사람의 방 %s이 보인다", a[0])
				}
			},
			"계정은 보관되어 있다": func([]string) {
				if err := accounts.CanSignOut(current); err != nil {
					t.Fatal(err)
				}
			},
		}
	})
}

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}
