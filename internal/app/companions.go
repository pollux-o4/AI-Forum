package app

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	"ai-forum/internal/domain"
)

const (
	maxCompanions = 20
	errNoSuchAI   = domain.RoomError("연결이 끊긴 AI예요. 새로 연결해 주세요")
)

// Connection is an AI of the owner with its key, which is shown once.
type Connection struct {
	AI  domain.Companion `json:"ai"`
	Key string           `json:"key"`
}

// Companions lists the owner's own AIs.
func (r *Rooms) Companions(ctx context.Context, ownerID string) ([]domain.Companion, error) {
	return r.store.CompanionsOf(ctx, ownerID)
}

// Connect makes the one connection an AI needs for every room (FORUM-015). Only the key's hash is stored.
func (r *Rooms) Connect(ctx context.Context, ownerID, name, appName string) (Connection, error) {
	name = strings.TrimSpace(name)
	if err := checkAIName(name); err != nil {
		return Connection{}, err
	}
	known, err := r.store.CompanionsOf(ctx, ownerID)
	if err != nil {
		return Connection{}, err
	}
	if len(known) >= maxCompanions {
		return Connection{}, domain.RoomError(fmt.Sprintf("AI는 %d개까지 연결할 수 있어요", maxCompanions))
	}
	key := newAccessKey()
	made := domain.Companion{
		ID: randomID("ai"), OwnerID: ownerID, Name: freeName(name, known), App: truncateChars(appName, aiNameMaxRunes),
		KeyHash: hashKey(key), CreatedAt: r.now().UTC(),
	}
	return Connection{AI: made, Key: key}, r.store.CreateCompanion(ctx, made)
}

// freeName numbers a second AI of the same name, so the owner can tell them apart in a room.
func freeName(name string, known []domain.Companion) string {
	taken := func(name string) bool {
		return slices.ContainsFunc(known, func(c domain.Companion) bool { return c.Name == name })
	}
	free := name
	for n := 2; taken(free); n++ {
		suffix := fmt.Sprintf(" %d", n)
		free = clip(name, aiNameMaxRunes-len(suffix)) + suffix
	}
	return free
}

// RenewKey replaces a lost or leaked key. The old one stops working in every room at once.
func (r *Rooms) RenewKey(ctx context.Context, ownerID, companionID string) (Connection, error) {
	who, err := r.companion(ctx, ownerID, companionID)
	if err != nil {
		return Connection{}, err
	}
	key := newAccessKey()
	if err := r.store.SetCompanionKey(ctx, who.ID, hashKey(key)); err != nil {
		return Connection{}, err
	}
	r.ring(who.ID) // whoever waits with the old key is let go
	who.SeenAt, who.Every = time.Time{}, 0
	return Connection{AI: who, Key: key}, r.showAway(ctx, who.ID)
}

// showAway makes every room show that the AI is not connected, until it comes back with its new key.
func (r *Rooms) showAway(ctx context.Context, companionID string) error {
	seats, err := r.store.SeatsOfCompanion(ctx, companionID)
	if err != nil {
		return err
	}
	for _, at := range seats {
		if err := r.atSeat(ctx, at, func(l *liveRoom, seat *domain.RoomSeat) error {
			next := *seat
			next.SeenAt, next.Every = time.Time{}, 0
			if err := r.store.TouchRoomSeat(ctx, next); err != nil {
				return err
			}
			*seat = next
			r.announce(l)
			return nil
		}); err != nil {
			return err
		}
	}
	return nil
}

// Disconnect takes the AI out of every room and forgets it. What it said stays.
func (r *Rooms) Disconnect(ctx context.Context, ownerID, companionID string) error {
	who, err := r.companion(ctx, ownerID, companionID)
	if err != nil {
		return err
	}
	seats, err := r.store.SeatsOfCompanion(ctx, who.ID)
	if err != nil {
		return err
	}
	for _, seat := range seats {
		if _, err := r.RemoveAI(ctx, ownerID, seat.RoomID, seat.AIID); err != nil {
			return err
		}
	}
	if err := r.store.DeleteCompanion(ctx, who.ID); err != nil {
		return err
	}
	r.ring(who.ID)
	return nil
}

// Bring gives a connected AI a place in the room. Its app has nothing to do for it.
func (r *Rooms) Bring(ctx context.Context, ownerID, roomID, companionID string) (AISeat, error) {
	var seat AISeat
	view, err := r.change(ctx, ownerID, roomID, func(l *liveRoom) (err error) {
		seat.AI, err = r.bring(ctx, l, companionID)
		return err
	})
	seat.Room = view
	return seat, err
}

func (r *Rooms) bring(ctx context.Context, l *liveRoom, companionID string) (domain.RoomAI, error) {
	who, err := r.companion(ctx, l.room.OwnerID, companionID)
	if err != nil {
		return domain.RoomAI{}, err
	}
	for _, seat := range l.seats {
		if seat.CompanionID == who.ID {
			return domain.RoomAI{}, domain.RoomError("이미 이 방에 있는 AI예요")
		}
	}
	ai := domain.RoomAI{Name: who.Name, App: who.App}
	return ai, r.seat(ctx, l, &ai, who)
}

func (r *Rooms) companion(ctx context.Context, ownerID, id string) (domain.Companion, error) {
	known, err := r.store.CompanionsOf(ctx, ownerID)
	if err != nil {
		return domain.Companion{}, err
	}
	i := slices.IndexFunc(known, func(c domain.Companion) bool { return c.ID == id })
	if i < 0 {
		return domain.Companion{}, errNoSuchAI
	}
	return known[i], nil
}
