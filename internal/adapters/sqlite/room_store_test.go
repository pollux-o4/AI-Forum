package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"path/filepath"
	"reflect"
	"testing"
	"time"

	"ai-forum/internal/adapters/sqlite/dbtest"
	"ai-forum/internal/domain"
)

func openRoomTestStore(t *testing.T) (*Store, time.Time) {
	t.Helper()
	store := dbtest.Open(t, Open)
	return store, time.Date(2026, 6, 1, 10, 0, 0, 0, time.UTC)
}

func TestData004RoomAndPostsRoundTrip(t *testing.T) {
	ctx := context.Background()
	store, now := openRoomTestStore(t)

	acc := domain.Account{ID: "acct-1", Plan: domain.PlanFree, Anchor: now, CreatedAt: now}
	if err := store.CreateAccount(ctx, acc, "k1"); err != nil {
		t.Fatal(err)
	}
	r1 := domain.Room{ID: "r1", OwnerID: acc.ID, Title: "First", Auto: false, CreatedAt: now}
	r2 := domain.Room{ID: "r2", OwnerID: acc.ID, Title: "Second", Auto: true, CreatedAt: now.Add(time.Minute)}
	if err := store.CreateRoom(ctx, r1); err != nil {
		t.Fatal(err)
	}
	if err := store.CreateRoom(ctx, r2); err != nil {
		t.Fatal(err)
	}

	got, err := store.RoomByID(ctx, r1.ID)
	if err != nil || got != r1 {
		t.Fatalf("RoomByID = %+v, %v", got, err)
	}
	if _, err := store.RoomByID(ctx, "missing"); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("missing room err = %v", err)
	}
	r1.Auto = true
	if err := store.UpdateRoom(ctx, r1); err != nil {
		t.Fatal(err)
	}
	if rooms, err := store.RoomsOf(ctx, acc.ID); err != nil || len(rooms) != 2 || rooms[0].ID != r2.ID || !rooms[1].Auto {
		t.Fatalf("RoomsOf = %+v, %v", rooms, err)
	}

	full := domain.Post{
		Seq:      1,
		At:       now,
		Kind:     domain.PostBrief,
		From:     "ai-1",
		Ask:      2,
		Job:      1,
		To:       "ai-2",
		Gist:     "summary",
		Body:     "details",
		Pass:     true,
		Blocked:  true,
		Evidence: []string{"https://example.com"},
		Option:   "opt-a",
		AI:       &domain.RoomAI{ID: "ai-1", Name: "Alpha", App: "claude"},
		Brief: &domain.Brief{
			Jobs: map[string][]domain.JobPlan{
				"opt-a": {{To: "ai-1", Title: "Write", DoneWhen: "Merged"}},
			},
		},
	}
	if err := store.AppendPosts(ctx, r1.ID, full); err != nil {
		t.Fatal(err)
	}
	posts, err := store.ListPosts(ctx, r1.ID)
	if err != nil || len(posts) != 1 || !reflect.DeepEqual(posts[0], full) {
		t.Fatalf("ListPosts = %+v, %v", posts, err)
	}
	if post, err := store.PostAt(ctx, r1.ID, full.Seq); err != nil || !reflect.DeepEqual(post, full) {
		t.Fatalf("PostAt = %+v, %v", post, err)
	}
	if _, err := store.PostAt(ctx, r1.ID, full.Seq+1); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("없는 글의 오류 = %v", err)
	}
}

func TestData004AppendPostsConflictIsAtomic(t *testing.T) {
	ctx := context.Background()
	store, now := openRoomTestStore(t)

	acc := domain.Account{ID: "acct-1", Plan: domain.PlanFree, Anchor: now, CreatedAt: now}
	if err := store.CreateAccount(ctx, acc, "k1"); err != nil {
		t.Fatal(err)
	}
	if err := store.CreateRoom(ctx, domain.Room{ID: "r1", OwnerID: acc.ID, Title: "Room", CreatedAt: now}); err != nil {
		t.Fatal(err)
	}
	p1 := domain.Post{Seq: 1, At: now, Kind: domain.PostAsk, From: domain.FromUser, Body: "one"}
	if err := store.AppendPosts(ctx, "r1", p1); err != nil {
		t.Fatal(err)
	}
	p2 := domain.Post{Seq: 2, At: now, Kind: domain.PostAdd, From: domain.FromUser, Body: "two"}
	dup := domain.Post{Seq: 1, At: now, Kind: domain.PostStop, From: domain.FromUser}
	if err := store.AppendPosts(ctx, "r1", p2, dup); !errors.Is(err, domain.ErrPostConflict) {
		t.Fatalf("expected ErrPostConflict, got %v", err)
	}
	posts, err := store.ListPosts(ctx, "r1")
	if err != nil || len(posts) != 1 || posts[0].Seq != 1 {
		t.Fatalf("conflict should leave only seq 1, got %+v, %v", posts, err)
	}
}

// 검증: DATA-004, FORUM-015. 자리마다 있던 열쇠가 AI의 열쇠가 되고, 하던 일은 그대로 이어진다.
func Test_forum_015_seats_connected_before_keep_their_key(t *testing.T) {
	ctx := context.Background()
	db, err := sql.Open("sqlite", filepath.Join(t.TempDir(), "old.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	db.SetMaxOpenConns(1)
	run := func(query string, args ...any) {
		t.Helper()
		if _, err := db.ExecContext(ctx, query, args...); err != nil {
			t.Fatalf("%s: %v", query, err)
		}
	}
	now := formatTime(time.Date(2026, 12, 26, 9, 0, 0, 0, time.UTC))
	run(`CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)`)
	for _, m := range migrations[:7] {
		run(m.sql)
		run(`INSERT INTO schema_migrations VALUES (?, ?, ?)`, m.version, m.name, now)
	}
	store := &Store{db: db}
	owner := domain.Account{ID: "acct-1", Plan: domain.PlanFree, CreatedAt: time.Now()}
	if err := store.CreateAccount(ctx, owner, "account-key"); err != nil {
		t.Fatal(err)
	}
	run(`INSERT INTO rooms VALUES ('room-1', 'acct-1', '여행', 0, ?)`, now)
	for i, ai := range []string{`{"id":"a1","name":"피클","app":"pickle"}`, `{"id":"a2","name":"코덱스","app":"pc-codex"}`} {
		run(`INSERT INTO room_posts VALUES ('room-1', ?, ?)`, i+1, `{"kind":"join","ai":`+ai+`}`)
		run(`INSERT INTO room_seats VALUES ('room-1', ?, ?, 5, ?, ?)`, fmt.Sprintf("a%d", i+1), fmt.Sprintf("hash-%d", i+1), now, now)
	}
	if err := store.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	pickle, err := store.CompanionByKey(ctx, "hash-1")
	if err != nil || pickle.Name != "피클" || pickle.App != "pickle" || pickle.Rooms != 1 || pickle.SeenAt.IsZero() {
		t.Fatalf("옮긴 AI: %+v, %v", pickle, err)
	}
	seats, err := store.SeatsOfCompanion(ctx, pickle.ID)
	if err != nil || len(seats) != 1 || seats[0].AIID != "a1" || seats[0].ReadSeq != 5 {
		t.Fatalf("옮긴 자리: %+v, %v", seats, err)
	}
	if err := store.TouchCompanion(ctx, pickle.ID, pickle.SeenAt, 1800); err != nil {
		t.Fatal(err)
	}
	if known, _ := store.CompanionsOf(ctx, "acct-1"); len(known) != 1 || known[0].Every != 1800 {
		t.Fatalf("이 PC의 AI까지 옮겼거나 오는 간격을 잃었다: %+v", known)
	}
	if all, _ := store.ListRoomSeats(ctx, "room-1"); len(all) != 2 || all[0].Every != 1800 {
		t.Fatalf("자리가 사라졌다: %+v", all)
	}
	if err := store.DeleteCompanion(ctx, pickle.ID); err != nil {
		t.Fatal(err)
	}
}

func TestForum009AdoptIdentityBranches(t *testing.T) {
	ctx := context.Background()
	store, now := openRoomTestStore(t)

	a1 := domain.Account{ID: "acct-a", Plan: domain.PlanFree, Anchor: now, CreatedAt: now}
	a2 := domain.Account{ID: "acct-b", Plan: domain.PlanFree, Anchor: now, CreatedAt: now}
	if err := store.CreateAccount(ctx, a1, "key-a"); err != nil {
		t.Fatal(err)
	}
	if err := store.CreateAccount(ctx, a2, "key-b"); err != nil {
		t.Fatal(err)
	}
	if err := store.CreateRoom(ctx, domain.Room{ID: "r-a", OwnerID: a1.ID, Title: "Trip", CreatedAt: now}); err != nil {
		t.Fatal(err)
	}
	if err := store.CreateRoom(ctx, domain.Room{ID: "r-b", OwnerID: a2.ID, Title: "Move", CreatedAt: now}); err != nil {
		t.Fatal(err)
	}
	if err := store.Reserve(ctx, domain.Reservation{AccountID: a2.ID, Ref: "ref-b", Cost: 1, Limit: 10, Since: now, At: now}); err != nil {
		t.Fatal(err)
	}

	// 1. New subject on unkept account binds to current account.
	got, err := store.AdoptIdentity(ctx, a1.ID, domain.Identity{Subject: "sub-1", Email: "old@example.com"}, now)
	if err != nil || got.ID != a1.ID || !got.Kept || got.Email != "old@example.com" {
		t.Fatalf("bind new = %+v, %v", got, err)
	}

	// 2. Same subject on same account updates email only.
	got, err = store.AdoptIdentity(ctx, a1.ID, domain.Identity{Subject: "sub-1", Email: "new@example.com"}, now.Add(time.Minute))
	if err != nil || got.ID != a1.ID || got.Email != "new@example.com" {
		t.Fatalf("update email = %+v, %v", got, err)
	}

	// 3. New subject on already-kept account opens a separate free account.
	other, err := store.AdoptIdentity(ctx, a1.ID, domain.Identity{Subject: "sub-2", Email: "other@example.com"}, now.Add(2*time.Minute))
	if err != nil || other.ID == a1.ID || other.Plan != domain.PlanFree || !other.Kept || other.Email != "other@example.com" {
		t.Fatalf("separate account = %+v, %v", other, err)
	}

	// 4. Existing subject on another free unkept account moves rooms, not ledger or keys.
	got, err = store.AdoptIdentity(ctx, a2.ID, domain.Identity{Subject: "sub-1", Email: "new@example.com"}, now.Add(3*time.Minute))
	if err != nil || got.ID != a1.ID {
		t.Fatalf("switch account = %+v, %v", got, err)
	}
	rooms, err := store.RoomsOf(ctx, a1.ID)
	if err != nil || len(rooms) != 2 {
		t.Fatalf("moved rooms = %+v, %v", rooms, err)
	}
	if used, err := store.CreditsUsed(ctx, a1.ID, now); err != nil || used != 0 {
		t.Fatalf("ledger should not move, got %d, %v", used, err)
	}
	if byKey, err := store.AccountByKey(ctx, "key-b"); err != nil || byKey.ID != a2.ID {
		t.Fatalf("key should stay on acct-b, got %+v, %v", byKey, err)
	}
}
