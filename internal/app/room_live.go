package app

import (
	"ai-forum/internal/domain"
	"context"
	"fmt"
	"slices"
	"sync"
	"time"
)

// liveRoom is one room kept in memory: the log applied so far, without the long texts, which stay
// in the store until someone asks. It can be dropped at any time, because enter rebuilds it.
type liveRoom struct {
	mu      sync.Mutex
	loaded  bool
	room    domain.Room
	state   domain.RoomState
	seats   map[string]*domain.RoomSeat // by AI id
	changed chan struct{}               // closed at every change, to release waiting bells
	told    int64                       // open screens know the room up to this post
	held    map[string]int              // answers held open, by AI id
	runs    map[string]*roomRun         // answers the server is waiting for, by AI id
}

// enter returns the room locked, loaded and with overdue waiting settled.
func (r *Rooms) enter(ctx context.Context, roomID string) (*liveRoom, error) {
	r.mu.Lock()
	l := r.live[roomID]
	if l == nil {
		if len(r.live) >= liveRoomLimit {
			r.dropQuietRooms()
		}
		l = &liveRoom{changed: make(chan struct{}), held: make(map[string]int), runs: make(map[string]*roomRun)}
		r.live[roomID] = l
	}
	r.mu.Unlock()

	l.mu.Lock()
	if !l.loaded {
		if err := r.load(ctx, l, roomID); err != nil {
			l.mu.Unlock()
			r.forget(roomID, l)
			return nil, err
		}
	}
	if err := r.settle(ctx, l); err != nil {
		l.mu.Unlock()
		return nil, err
	}
	return l, nil
}

func (r *Rooms) load(ctx context.Context, l *liveRoom, roomID string) error {
	room, err := r.store.RoomByID(ctx, roomID)
	if err != nil {
		return err
	}
	posts, err := r.store.ListPosts(ctx, roomID)
	if err != nil {
		return err
	}
	seats, err := r.store.ListRoomSeats(ctx, roomID)
	if err != nil {
		return err
	}
	var state domain.RoomState
	for _, p := range posts {
		if err := state.Apply(p); err != nil {
			return fmt.Errorf("replay room %s post %d: %w", roomID, p.Seq, err)
		}
	}
	l.room, l.state, l.loaded = room, state, true
	l.seats = make(map[string]*domain.RoomSeat, len(seats))
	for _, seat := range seats {
		l.seats[seat.AIID] = &seat
	}
	r.wake(l) // a restart must not leave work unfinished
	return nil
}

// settle goes on without AIs that kept a discussion waiting too long. It runs whenever anyone looks,
// so no timer has to survive a restart.
func (r *Rooms) settle(ctx context.Context, l *liveRoom) error {
	moved := false
	for {
		overdue := l.overdue(r.now())
		if overdue == nil {
			break
		}
		if err := r.commit(ctx, l, *overdue); err != nil {
			return err
		}
		moved = true
	}
	if moved {
		r.announce(l)
	}
	return nil
}

// overdue finds one AI, or a whole crew, that is not worth waiting for any longer.
func (l *liveRoom) overdue(now time.Time) *domain.Post {
	for _, a := range l.state.Open() {
		if !a.CanSkip() {
			continue
		}
		missing := a.Missing()
		late := slices.DeleteFunc(slices.Clone(missing), func(ai string) bool { return l.runs[ai] != nil || now.Before(l.waitsUntil(a, ai)) })
		skip := domain.Post{Kind: domain.PostSkip, From: domain.FromServer, Ask: a.Seq}
		switch len(late) {
		case 0:
			continue
		case len(missing):
			return &skip
		default:
			skip.To = late[0]
			return &skip
		}
	}
	return nil
}

// waitsUntil is when the discussion goes on without this AI: sooner once it has picked its work up.
func (l *liveRoom) waitsUntil(a *domain.Ask, ai string) time.Time {
	until := a.StageAt.Add(domain.StageWait)
	seat := l.seats[ai]
	if seat == nil {
		return until
	}
	for _, d := range l.state.Duties(ai) {
		if d.Ask != a.Seq || d.Kind == domain.DutyJob || seat.ReadSeq < d.Since {
			continue
		}
		started := a.StageAt
		if seat.ReadAt.After(started) {
			started = seat.ReadAt
		}
		if soon := started.Add(domain.WorkWait); soon.Before(until) {
			until = soon
		}
	}
	return until
}

// due is when the screen should look again, because someone will have waited long enough.
func (l *liveRoom) due(a *domain.Ask) (time.Time, bool) {
	var first time.Time
	if !a.CanSkip() {
		return first, false
	}
	for _, ai := range a.Missing() {
		if l.runs[ai] != nil {
			continue
		}
		if until := l.waitsUntil(a, ai); first.IsZero() || until.Before(first) {
			first = until
		}
	}
	return first, !first.IsZero()
}

// commit applies the posts, adds what the rules decide by themselves, and stores everything at once.
// Any failure after the first post leaves memory ahead of the log, so the room is loaded again.
func (r *Rooms) commit(ctx context.Context, l *liveRoom, posts ...domain.Post) error {
	added, err := r.applyAll(l, posts)
	if err == nil && l.room.Auto {
		var chosen []domain.Post
		chosen, err = r.applyAll(l, automaticChoices(&l.state))
		added = append(added, chosen...)
	}
	if err == nil && len(added) > 0 {
		err = r.store.AppendPosts(ctx, l.room.ID, added...)
	}
	if err != nil {
		if len(added) > 0 {
			l.loaded = false
		}
		return err
	}
	if len(added) > 0 {
		close(l.changed)
		l.changed = make(chan struct{})
		r.wake(l)
	}
	return nil
}

// applyAll returns the posts that were applied, also when a later one is refused.
func (r *Rooms) applyAll(l *liveRoom, posts []domain.Post) ([]domain.Post, error) {
	var added []domain.Post
	for _, p := range posts {
		p.Seq, p.At = l.state.Seq+1, r.now().UTC()
		if err := l.state.Apply(p); err != nil {
			return added, err
		}
		added = append(added, p)
	}
	return added, nil
}

func automaticChoices(s *domain.RoomState) []domain.Post {
	var out []domain.Post
	for _, a := range s.Open() {
		if a.Stage == domain.AskChoose {
			out = append(out, domain.Post{
				Kind: domain.PostChoose, From: domain.FromServer, Ask: a.Seq, Option: a.Decision.RecommendedID,
			})
		}
	}
	return out
}

// commitWithSeat stores the seat first: a seat without a join is harmless, a join without a seat is not.
func (r *Rooms) commitWithSeat(ctx context.Context, l *liveRoom, seat domain.RoomSeat, p domain.Post) error {
	if err := r.store.SaveRoomSeat(ctx, seat); err != nil {
		return err
	}
	if err := r.commit(ctx, l, p); err != nil {
		_ = r.store.DropRoomSeat(ctx, seat.RoomID, seat.AIID)
		return err
	}
	l.seats[seat.AIID] = &seat
	return nil
}

func (r *Rooms) announce(l *liveRoom) RoomView {
	view := r.viewOf(l, l.told)
	l.told = l.state.Seq
	if r.events != nil {
		r.events.Publish(l.room.ID, view)
	}
	return view
}

func (r *Rooms) forget(roomID string, l *liveRoom) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.live[roomID] == l {
		delete(r.live, roomID)
	}
}

// dropQuietRooms frees rooms nobody is using right now. The caller holds r.mu.
func (r *Rooms) dropQuietRooms() {
	for id, l := range r.live {
		if l.mu.TryLock() {
			if len(l.runs) == 0 {
				l.loaded = false // anyone who already holds the pointer loads it again
				delete(r.live, id)
			}
			l.mu.Unlock()
		}
	}
}

func sameVoice(voices []domain.Voice, ai string) bool {
	return slices.ContainsFunc(voices, func(v domain.Voice) bool { return v.AI == ai })
}
