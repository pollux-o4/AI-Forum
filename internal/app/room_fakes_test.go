package app

import (
	"ai-forum/internal/domain"
	"context"
	"slices"
	"sync"
	"testing"
	"time"
)

// memRoomStore is a RoomStore in memory. failAppend makes the next append fail once.
type memRoomStore struct {
	mu         sync.Mutex
	rooms      []domain.Room
	posts      map[string][]domain.Post
	seats      []domain.RoomSeat
	ais        []domain.Companion
	failAppend error
}

func newMemRoomStore() *memRoomStore { return &memRoomStore{posts: map[string][]domain.Post{}} }

func (m *memRoomStore) lock() func() { m.mu.Lock(); return m.mu.Unlock }

func (m *memRoomStore) CreateRoom(_ context.Context, room domain.Room) error {
	defer m.lock()()
	m.rooms = append(m.rooms, room)
	return nil
}

func (m *memRoomStore) RoomByID(_ context.Context, id string) (domain.Room, error) {
	defer m.lock()()
	for _, r := range m.rooms {
		if r.ID == id {
			return r, nil
		}
	}
	return domain.Room{}, domain.ErrNotFound
}

func (m *memRoomStore) RoomsOf(_ context.Context, ownerID string) ([]domain.Room, error) {
	defer m.lock()()
	return slices.DeleteFunc(slices.Clone(m.rooms), func(r domain.Room) bool { return r.OwnerID != ownerID }), nil
}

func (m *memRoomStore) UpdateRoom(_ context.Context, room domain.Room) error {
	defer m.lock()()
	for i := range m.rooms {
		if m.rooms[i].ID == room.ID {
			m.rooms[i] = room
		}
	}
	return nil
}

func (m *memRoomStore) DeleteRoom(_ context.Context, roomID string) error {
	defer m.lock()()
	before := len(m.rooms)
	m.rooms = slices.DeleteFunc(m.rooms, func(r domain.Room) bool { return r.ID == roomID })
	if len(m.rooms) == before {
		return domain.ErrNotFound
	}
	delete(m.posts, roomID)
	m.seats = slices.DeleteFunc(m.seats, func(s domain.RoomSeat) bool { return s.RoomID == roomID })
	return nil
}

func (m *memRoomStore) AppendPosts(_ context.Context, id string, posts ...domain.Post) error {
	defer m.lock()()
	if err := m.failAppend; err != nil {
		m.failAppend = nil
		return err
	}
	if len(posts) > 0 && posts[0].Seq != int64(len(m.posts[id]))+1 {
		return domain.ErrPostConflict
	}
	m.posts[id] = append(m.posts[id], posts...)
	return nil
}

func (m *memRoomStore) ListPosts(_ context.Context, id string) ([]domain.Post, error) {
	defer m.lock()()
	return slices.Clone(m.posts[id]), nil
}

func (m *memRoomStore) PostAt(_ context.Context, id string, seq int64) (domain.Post, error) {
	defer m.lock()()
	if seq < 1 || seq > int64(len(m.posts[id])) {
		return domain.Post{}, domain.ErrNotFound
	}
	return m.posts[id][seq-1], nil
}

func (m *memRoomStore) SaveRoomSeat(ctx context.Context, seat domain.RoomSeat) error {
	_ = m.DropRoomSeat(ctx, seat.RoomID, seat.AIID)
	defer m.lock()()
	m.seats = append(m.seats, seat)
	return nil
}

func (m *memRoomStore) DropRoomSeat(_ context.Context, roomID, aiID string) error {
	defer m.lock()()
	m.seats = slices.DeleteFunc(m.seats, func(s domain.RoomSeat) bool { return s.RoomID == roomID && s.AIID == aiID })
	return nil
}

func (m *memRoomStore) ListRoomSeats(_ context.Context, roomID string) ([]domain.RoomSeat, error) {
	defer m.lock()()
	return slices.DeleteFunc(slices.Clone(m.seats), func(s domain.RoomSeat) bool { return s.RoomID != roomID }), nil
}

func (m *memRoomStore) TouchRoomSeat(_ context.Context, seat domain.RoomSeat) error {
	defer m.lock()()
	for i := range m.seats {
		if s := &m.seats[i]; s.RoomID == seat.RoomID && s.AIID == seat.AIID {
			s.ReadSeq, s.ReadAt, s.SeenAt = seat.ReadSeq, seat.ReadAt, seat.SeenAt
		}
	}
	return nil
}

func (m *memRoomStore) SeatsOfCompanion(_ context.Context, id string) ([]domain.RoomSeat, error) {
	defer m.lock()()
	return slices.DeleteFunc(slices.Clone(m.seats), func(s domain.RoomSeat) bool { return s.CompanionID != id }), nil
}

func (m *memRoomStore) CreateCompanion(_ context.Context, c domain.Companion) error {
	defer m.lock()()
	m.ais = append(m.ais, c)
	return nil
}

func (m *memRoomStore) CompanionsOf(_ context.Context, ownerID string) ([]domain.Companion, error) {
	defer m.lock()()
	return slices.DeleteFunc(slices.Clone(m.ais), func(c domain.Companion) bool { return c.OwnerID != ownerID }), nil
}

func (m *memRoomStore) CompanionByKey(_ context.Context, hash string) (domain.Companion, error) {
	defer m.lock()()
	for _, c := range m.ais {
		if c.KeyHash == hash {
			return c, nil
		}
	}
	return domain.Companion{}, domain.ErrNotFound
}

func (m *memRoomStore) editCompanion(id string, edit func(*domain.Companion)) error {
	defer m.lock()()
	for i := range m.ais {
		if m.ais[i].ID == id {
			edit(&m.ais[i])
			return nil
		}
	}
	return domain.ErrNotFound
}

func (m *memRoomStore) SetCompanionKey(_ context.Context, id, hash string) error {
	return m.editCompanion(id, func(c *domain.Companion) { c.KeyHash, c.SeenAt, c.Every = hash, time.Time{}, 0 })
}

func (m *memRoomStore) TouchCompanion(_ context.Context, id string, at time.Time, every int) error {
	return m.editCompanion(id, func(c *domain.Companion) { c.SeenAt, c.Every = at, every })
}

func (m *memRoomStore) DeleteCompanion(_ context.Context, id string) error {
	defer m.lock()()
	m.ais = slices.DeleteFunc(m.ais, func(c domain.Companion) bool { return c.ID == id })
	return nil
}

const roomOwner = "acct-1"

// roomWorld is one room with named AIs and a clock that only moves when told to.
type roomWorld struct {
	*Rooms
	t      *testing.T
	ctx    context.Context
	store  *memRoomStore
	now    time.Time
	roomID string
	ids    map[string]string // name -> AI id
	keys   map[string]string // name -> key
	seen   map[string]SeenRooms
	last   error
	timeUp chan time.Time // sends when a held answer has waited long enough
}

func newRoomWorld(t *testing.T) *roomWorld {
	t.Helper()
	w := &roomWorld{
		t: t, ctx: context.Background(), store: newMemRoomStore(),
		now: time.Date(2026, 12, 23, 9, 0, 0, 0, time.UTC), ids: map[string]string{}, keys: map[string]string{}, seen: map[string]SeenRooms{}, timeUp: make(chan time.Time),
	}
	w.Rooms = NewRooms(w.store, nil, WithRoomClock(func() time.Time { return w.now }), WithRoomTimer(func(time.Duration) <-chan time.Time { return w.timeUp }))
	room, err := w.Create(w.ctx, roomOwner, "여행")
	w.must(err)
	w.roomID = room.ID
	return w
}

func (w *roomWorld) must(err error) {
	w.t.Helper()
	if err != nil {
		w.t.Fatal(err)
	}
}

func (w *roomWorld) invite(names ...string) {
	for _, name := range names {
		seat, err := w.AddAI(w.ctx, roomOwner, w.roomID, name, "")
		w.must(err)
		w.ids[name], w.keys[name] = seat.AI.ID, seat.Key
	}
}

func (w *roomWorld) act(p domain.Post) RoomView {
	w.t.Helper()
	view, err := w.Act(w.ctx, roomOwner, w.roomID, p)
	w.must(err)
	return view
}

func (w *roomWorld) view() RoomView {
	w.t.Helper()
	view, err := w.View(w.ctx, roomOwner, w.roomID)
	w.must(err)
	return view
}

func (w *roomWorld) ask() *domain.Ask {
	w.t.Helper()
	asks := w.view().Asks
	return asks[len(asks)-1]
}

func (w *roomWorld) todo(name string) []domain.Task {
	w.t.Helper()
	return w.look(name, nil).Todo
}

// look remembers the reading position, as an app that is still in its run would.
func (w *roomWorld) look(name string, seen SeenRooms) Work {
	w.t.Helper()
	b, err := w.Check(w.ctx, w.keys[name], Look{Seen: seen})
	w.must(err)
	w.seen[name] = b.Seen
	return b
}

// answer does the AI's first duty and remembers a refusal instead of failing.
func (w *roomWorld) answer(name string, s Submission) {
	w.t.Helper()
	todo := w.todo(name)
	if len(todo) == 0 {
		w.t.Fatalf("%s에게 할 일이 없다", name)
	}
	s.Duty = todo[0].ID
	_, w.last = w.Submit(w.ctx, w.keys[name], s)
}

func (w *roomWorld) rings(name string) bool {
	w.t.Helper()
	rings, err := w.Ring(w.ctx, w.keys[name], 0)
	w.must(err)
	return rings
}
