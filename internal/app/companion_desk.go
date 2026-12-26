package app

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"ai-forum/internal/domain"
)

// SeenRooms is an AI's reading position in each of its rooms, by the room's short name.
type SeenRooms map[string]domain.Seen

// UnmarshalJSON treats anything unreadable as nothing seen, like domain.Seen.
func (s *SeenRooms) UnmarshalJSON(raw []byte) error {
	var wrapped string
	if json.Unmarshal(raw, &wrapped) == nil {
		raw = []byte(wrapped)
	}
	var seen map[string]domain.Seen
	if json.Unmarshal(raw, &seen) == nil {
		*s = seen
	}
	return nil
}

// RoomRef tells an AI which of its rooms the work is from.
type RoomRef struct {
	ID    string `json:"id"`
	Title string `json:"title"`
}

// Work is what an AI gets when it looks: the duties of one room, however many it is in (FORUM-015).
type Work struct {
	Room *RoomRef `json:"room,omitempty"` // none when there is nothing to do
	domain.Briefing
	Seen SeenRooms `json:"seen,omitempty"`
}

// roomNameLen is how much of a room's random id an AI reads and sends back at every step.
const roomNameLen = 8

// shortRoom names a room for the AIs in it. It only has to differ among the rooms of one AI.
func shortRoom(roomID string) string {
	name := strings.TrimPrefix(roomID, "room-")
	return name[:min(len(name), roomNameLen)]
}

// LookMaxWait is the longest one answer is held. Apps give up on a call that takes much longer.
const LookMaxWait = 25 * time.Second

// Check gives the AI what it has to do now, as far as it has not seen it, and marks it as picked up.
func (r *Rooms) Check(ctx context.Context, key string, look Look) (Work, error) {
	return r.check(ctx, key, look, "")
}

func (r *Rooms) check(ctx context.Context, key string, look Look, first string) (Work, error) {
	var work Work
	wait := LookMaxWait
	if !look.Wait {
		wait = 0
	}
	err := r.watch(ctx, key, wait, func(who domain.Companion, seats []domain.RoomSeat) (_ bool, err error) {
		work, err = r.workOf(ctx, who, seats, look.Seen, first)
		return work.Next != domain.NextWait, err
	})
	return work, err
}

// Submit records the answer and returns what is next, so the AI never has to ask again.
// Sending the same answer twice is accepted once.
func (r *Rooms) Submit(ctx context.Context, key string, s Submission) (Work, error) {
	room, duty, named := strings.Cut(s.Duty, "/")
	if !named {
		room, duty = "", s.Duty
	}
	var roomID string
	err := r.inRoom(ctx, key, room, func(l *liveRoom, seat *domain.RoomSeat) error {
		s.Duty, roomID = duty, l.room.ID
		if err := r.commitSubmission(ctx, l, seat.AIID, s); err != nil {
			return err
		}
		r.announce(l)
		return nil
	})
	if err != nil {
		return Work{}, err
	}
	return r.check(ctx, key, s.Look, roomID)
}

// ReadPost returns one full text, unless it is an opinion that is still secret.
func (r *Rooms) ReadPost(ctx context.Context, key, room string, seq int64) (domain.Post, error) {
	var post domain.Post
	err := r.inRoom(ctx, key, room, func(l *liveRoom, seat *domain.RoomSeat) (err error) {
		if post, err = r.store.PostAt(ctx, l.room.ID, seq); errors.Is(err, domain.ErrNotFound) {
			return domain.RoomError("존재하지 않는 글 번호예요")
		} else if err != nil {
			return err
		}
		if !l.state.Readable(post, seat.AIID) {
			post, err = domain.Post{}, domain.RoomError("모두 의견을 제출한 뒤에 볼 수 있어요")
		}
		return err
	})
	return post, err
}

// Ring answers without any model: is there work to pick up? It waits up to wait for some to appear.
func (r *Rooms) Ring(ctx context.Context, key string, wait time.Duration) (rings bool, err error) {
	err = r.watch(ctx, key, wait, func(_ domain.Companion, seats []domain.RoomSeat) (bool, error) {
		for i := range seats {
			err := r.atSeat(ctx, seats[i], func(l *liveRoom, seat *domain.RoomSeat) error {
				rings = l.state.Rings(*seat, r.now())
				return nil
			})
			if rings || err != nil {
				return rings, err
			}
		}
		return false, nil
	})
	return rings, err
}

// offer is what one room has for the AI.
type offer struct {
	seat  domain.RoomSeat
	fresh bool // not picked up yet
}

// before puts work nobody picked up first, then the room picked up longest ago. An AI that cannot
// finish something in one room still gets to the others.
func (o offer) before(other offer) bool {
	if o.fresh != other.fresh {
		return o.fresh
	}
	return o.seat.ReadAt.Before(other.seat.ReadAt)
}

// workOf looks through the AI's rooms and picks up the work of one. The room named first keeps its turn.
func (r *Rooms) workOf(ctx context.Context, who domain.Companion, seats []domain.RoomSeat, seen SeenRooms, first string) (Work, error) {
	work := Work{Briefing: domain.Briefing{You: who.Name, Todo: []domain.Task{}, Next: domain.NextDone}, Seen: SeenRooms{}}
	var best *offer
	for _, at := range seats {
		err := r.atSeat(ctx, at, func(l *liveRoom, seat *domain.RoomSeat) error {
			name := shortRoom(l.room.ID)
			seat.Every = who.Every
			next := l.state.NextFor(seat.AIID, r.now())
			if next != domain.NextDone && len(seen[name]) > 0 {
				work.Seen[name] = seen[name]
			}
			if next == domain.NextWork {
				found := offer{seat: *seat, fresh: l.state.Rings(*seat, r.now())}
				if best == nil || l.room.ID == first || best.seat.RoomID != first && found.before(*best) {
					best = &found
				}
				return nil
			}
			if next == domain.NextWait {
				work.Next = next
			}
			return r.arrive(ctx, l, seat, false)
		})
		if err != nil {
			return Work{}, err
		}
	}
	if best == nil {
		return work, nil
	}
	err := r.atSeat(ctx, best.seat, func(l *liveRoom, seat *domain.RoomSeat) error {
		name := shortRoom(l.room.ID)
		work.Briefing = l.state.Briefing(seat.AIID, seen[name], r.now())
		work.Seen[name] = work.Briefing.Seen
		work.Briefing.Seen = nil
		for i := range work.Todo {
			work.Todo[i].ID = name + "/" + work.Todo[i].ID
		}
		if len(work.Todo) > 0 {
			work.Room = &RoomRef{ID: name, Title: l.room.Title}
		}
		return r.arrive(ctx, l, seat, len(work.Todo) > 0)
	})
	return work, err
}

// arrive records the visit and shows the owner that the AI came or picked its work up.
func (r *Rooms) arrive(ctx context.Context, l *liveRoom, seat *domain.RoomSeat, pickedUp bool) error {
	noted, err := r.visit(ctx, l, seat, pickedUp)
	if noted {
		r.announce(l)
	}
	return err
}

// maxHeld is how many answers one AI may keep open. A key that leaks, or an app that retries without
// closing, must not use up the server (COST-002); one more is answered at once.
const maxHeld = 4

func (r *Rooms) hold(companionID string) (release func(), ok bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.held[companionID] >= maxHeld {
		return func() {}, false
	}
	r.held[companionID]++
	return func() {
		r.mu.Lock()
		defer r.mu.Unlock()
		if r.held[companionID]--; r.held[companionID] <= 0 {
			delete(r.held, companionID)
		}
	}, true
}

// bell is closed at the next change in any room of the AI.
func (r *Rooms) bell(companionID string) <-chan struct{} {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.bells[companionID] == nil {
		r.bells[companionID] = make(chan struct{})
	}
	return r.bells[companionID]
}

func (r *Rooms) ring(companionIDs ...string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, id := range companionIDs {
		if bell := r.bells[id]; bell != nil {
			close(bell)
			delete(r.bells, id)
		}
	}
}

// rouse rings for every AI that sits in the room.
func (r *Rooms) rouse(l *liveRoom) {
	ids := make([]string, 0, len(l.seats))
	for _, seat := range l.seats {
		if seat.CompanionID != "" {
			ids = append(ids, seat.CompanionID)
		}
	}
	r.ring(ids...)
}

// watch looks once, and again after every change in the AI's rooms until look is satisfied or time is up.
func (r *Rooms) watch(ctx context.Context, key string, wait time.Duration, look func(domain.Companion, []domain.RoomSeat) (bool, error)) error {
	var timeUp <-chan time.Time
	for {
		who, err := r.whoHas(ctx, key)
		if err != nil {
			return err
		}
		changed := r.bell(who.ID) // before looking, so that nothing in between is missed
		seats, err := r.store.SeatsOfCompanion(ctx, who.ID)
		if err != nil {
			return err
		}
		satisfied, err := look(who, seats)
		if err != nil || satisfied || wait <= 0 {
			return err
		}
		if timeUp == nil {
			release, ok := r.hold(who.ID)
			if !ok {
				return nil
			}
			defer release()
			timeUp = r.after(wait)
		}
		select {
		case <-changed:
		case <-timeUp:
			wait = 0 // one last look: waiting too long is noticed only by looking
		case <-ctx.Done():
			return ctx.Err()
		}
	}
}

// whoHas finds the AI by its key and notes that its app is alive, also before it is in any room.
func (r *Rooms) whoHas(ctx context.Context, key string) (domain.Companion, error) {
	who, err := r.store.CompanionByKey(ctx, hashKey(key))
	if err != nil {
		return who, err
	}
	if now := r.now().UTC(); now.Sub(who.SeenAt) >= seatTouchEvery {
		who.Visited(now)
		err = r.store.TouchCompanion(ctx, who.ID, who.SeenAt, who.Every)
	}
	return who, err
}

// atSeat runs fn in the seat's room. A seat that is gone meanwhile is passed over.
func (r *Rooms) atSeat(ctx context.Context, at domain.RoomSeat, fn func(*liveRoom, *domain.RoomSeat) error) error {
	l, err := r.enter(ctx, at.RoomID)
	if errors.Is(err, domain.ErrNotFound) {
		return nil
	} else if err != nil {
		return err
	}
	defer l.mu.Unlock()
	if seat := l.seats[at.AIID]; seat != nil && seat.CompanionID == at.CompanionID {
		return fn(l, seat)
	}
	return nil
}

// inRoom runs fn in the room the AI named. An AI with one room need not name it.
func (r *Rooms) inRoom(ctx context.Context, key, room string, fn func(*liveRoom, *domain.RoomSeat) error) error {
	who, err := r.whoHas(ctx, key)
	if err != nil {
		return err
	}
	seats, err := r.store.SeatsOfCompanion(ctx, who.ID)
	if err != nil {
		return err
	}
	err = domain.RoomError("그 방에 없어요. 받은 room과 할 일의 id를 그대로 입력해 주세요")
	for _, at := range seats {
		if shortRoom(at.RoomID) == room || room == "" && len(seats) == 1 {
			if gone := r.atSeat(ctx, at, func(l *liveRoom, seat *domain.RoomSeat) error {
				err = nil
				return fn(l, seat)
			}); gone != nil {
				return gone
			}
			return err
		}
	}
	return err
}
