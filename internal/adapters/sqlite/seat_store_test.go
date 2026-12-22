package sqlite

import (
	"context"
	"errors"
	"path/filepath"
	"testing"
	"time"

	"ai-forum/internal/domain"
)

func openSeatStore(t *testing.T) (*Store, time.Time) {
	t.Helper()
	store, err := Open(filepath.Join(t.TempDir(), "seats.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	now := time.Date(2026, 5, 1, 9, 0, 0, 0, time.UTC)
	if err := store.SaveSession(context.Background(), sampleSession(now)); err != nil {
		t.Fatal(err)
	}
	return store, now
}

func TestSeatStoreInviteExpiryAndReplacement(t *testing.T) {
	ctx := context.Background()
	store, now := openSeatStore(t)
	sid := sampleSession(now).ID

	expires := now.Add(24 * time.Hour)
	if err := store.SaveInvite(ctx, sid, "old", expires); err != nil {
		t.Fatal(err)
	}
	if err := store.SaveInvite(ctx, sid, "new", expires); err != nil {
		t.Fatal(err)
	}
	if _, err := store.SessionByInvite(ctx, "old", now); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("replaced invite should be ErrNotFound, got %v", err)
	}
	got, err := store.SessionByInvite(ctx, "new", now.Add(23*time.Hour))
	if err != nil || got != sid {
		t.Fatalf("live invite = %q, %v", got, err)
	}
	if _, err := store.SessionByInvite(ctx, "new", expires); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("expired invite should be ErrNotFound, got %v", err)
	}
}

func TestSeatStoreTakeLeaveAndConflicts(t *testing.T) {
	ctx := context.Background()
	store, now := openSeatStore(t)
	sid := sampleSession(now).ID
	first := domain.Seat{SessionID: sid, ParticipantID: "p-1", GuestName: "가", KeyHash: "k1", CreatedAt: now}

	if err := store.TakeSeat(ctx, first); err != nil {
		t.Fatal(err)
	}
	if err := store.TakeSeat(ctx, domain.Seat{SessionID: sid, ParticipantID: "p-1", GuestName: "나", KeyHash: "k2", CreatedAt: now}); !errors.Is(err, domain.ErrSeatTaken) {
		t.Fatalf("same seat = %v, want ErrSeatTaken", err)
	}
	if err := store.TakeSeat(ctx, domain.Seat{SessionID: sid, ParticipantID: "p-2", GuestName: "다", KeyHash: "k1", CreatedAt: now}); !errors.Is(err, domain.ErrSeatTaken) {
		t.Fatalf("same key = %v, want ErrSeatTaken", err)
	}

	got, err := store.SeatByKey(ctx, "k1")
	if err != nil || got.ParticipantID != "p-1" || !got.CreatedAt.Equal(now) {
		t.Fatalf("SeatByKey = %+v, %v", got, err)
	}
	seats, err := store.ListSeats(ctx, sid)
	if err != nil || len(seats) != 1 {
		t.Fatalf("ListSeats = %d, %v", len(seats), err)
	}

	if err := store.LeaveSeat(ctx, "k1"); err != nil {
		t.Fatal(err)
	}
	if _, err := store.SeatByKey(ctx, "k1"); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("left seat = %v, want ErrNotFound", err)
	}
	if err := store.LeaveSeat(ctx, "k1"); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("leave twice = %v, want ErrNotFound", err)
	}
}
