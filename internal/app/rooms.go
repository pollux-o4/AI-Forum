package app

import (
	"ai-forum/internal/domain"
	"context"
	"fmt"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const (
	maxRoomsPerAccount = 20
	roomTitleMaxRunes  = 40
	aiNameMaxRunes     = 20
	liveRoomLimit      = 500
	seatTouchEvery     = time.Minute // a visit with nothing to do is written at most this often
)

// ExampleApp marks an AI played by the RoomPlayer.
const ExampleApp = "example"

// Rooms is the use case behind every way into a room: screen, MCP, seat page and bell (ADR-0017).
type Rooms struct {
	store   domain.RoomStore
	events  domain.EventBroadcaster
	players []RoomPlayer
	mates   *LocalRoommates // the AIs of this PC; nil on a shared server
	limit   int
	now     func() time.Time
	after   func(time.Duration) <-chan time.Time

	mu    sync.Mutex
	live  map[string]*liveRoom
	work  sync.WaitGroup
	alive context.Context // ends every run when the server stops
	quit  context.CancelFunc
}

// RoomsOption configures Rooms.
type RoomsOption func(*Rooms)

// WithRoomClock injects the clock used for waiting limits.
func WithRoomClock(now func() time.Time) RoomsOption { return func(r *Rooms) { r.now = now } }

// WithRoomTimer injects the timer that ends a wait, so tests never wait on the wall clock.
func WithRoomTimer(after func(time.Duration) <-chan time.Time) RoomsOption {
	return func(r *Rooms) { r.after = after }
}

// WithRoomPlayers lets the server answer for the AIs these players know.
func WithRoomPlayers(players ...RoomPlayer) RoomsOption {
	return func(r *Rooms) { r.players = append(r.players, players...) }
}

// WithLocalRoommates lets the AIs of this PC join rooms, and Begin start with them.
func WithLocalRoommates(p LocalRoommates) RoomsOption {
	return func(r *Rooms) { r.players, r.mates = append(r.players, p), &p }
}

// WithRoomLimit changes how many rooms one account may have.
func WithRoomLimit(limit int) RoomsOption { return func(r *Rooms) { r.limit = limit } }

// NewRooms constructs Rooms. A nil events sends nothing to open screens.
func NewRooms(store domain.RoomStore, events domain.EventBroadcaster, opts ...RoomsOption) *Rooms {
	r := &Rooms{store: store, events: events, now: time.Now, after: time.After, live: make(map[string]*liveRoom), limit: maxRoomsPerAccount}
	r.alive, r.quit = context.WithCancel(context.Background())
	for _, opt := range opts {
		opt(r)
	}
	return r
}

func roomTitle(raw string) (string, error) {
	title := strings.TrimSpace(raw)
	if n := utf8.RuneCountInString(title); n < 1 || n > roomTitleMaxRunes {
		return "", domain.RoomError("방 이름은 1자 이상 40자 이하로 입력해 주세요")
	}
	return title, nil
}

// Create opens an empty room.
func (r *Rooms) Create(ctx context.Context, ownerID, rawTitle string) (domain.Room, error) {
	title, err := roomTitle(rawTitle)
	if err != nil {
		return domain.Room{}, err
	}
	owned, err := r.store.RoomsOf(ctx, ownerID)
	if err != nil {
		return domain.Room{}, err
	}
	if len(owned) >= r.limit {
		return domain.Room{}, domain.RoomError(fmt.Sprintf("방은 %d개까지 만들 수 있어요", r.limit))
	}
	room := domain.Room{ID: randomID("room"), OwnerID: ownerID, Title: title, CreatedAt: r.now().UTC()}
	return room, r.store.CreateRoom(ctx, room)
}

// List returns the account's rooms, newest first.
func (r *Rooms) List(ctx context.Context, ownerID string) ([]domain.Room, error) {
	return r.store.RoomsOf(ctx, ownerID)
}

// Spaces lists the account's rooms for the lobby (FORUM-010). A room that fails to replay still
// appears with its name and creation time so one broken log does not hide the rest.
func (r *Rooms) Spaces(ctx context.Context, ownerID string) ([]domain.Space, error) {
	rooms, err := r.store.RoomsOf(ctx, ownerID)
	if err != nil {
		return nil, err
	}
	spaces := make([]domain.Space, 0, len(rooms))
	for _, room := range rooms {
		space := domain.Space{
			Kind:  domain.SpaceRoom,
			ID:    room.ID,
			Title: room.Title,
			At:    room.CreatedAt,
		}
		_ = r.withRoom(ctx, ownerID, room.ID, func(l *liveRoom) error {
			if !l.state.At.IsZero() {
				space.At = l.state.At
			}
			for _, ai := range l.state.AIs {
				space.AIs = append(space.AIs, ai.Name)
			}
			open := l.state.Open()
			space.Open = len(open)
			for _, a := range open {
				if a.NeedsOwner() {
					space.Yours++
				}
			}
			return nil
		})
		spaces = append(spaces, space)
	}
	return spaces, nil
}

// Delete removes the owner's room, its log and its seats. Other accounts see ErrNotFound.
func (r *Rooms) Delete(ctx context.Context, ownerID, roomID string) error {
	return r.withRoom(ctx, ownerID, roomID, func(l *liveRoom) error {
		if err := r.store.DeleteRoom(ctx, roomID); err != nil {
			return err
		}
		l.loaded = false
		l.cancelRuns(nil)
		close(l.changed)
		l.changed = make(chan struct{})
		r.forget(roomID, l)
		return nil
	})
}

// DeleteAll removes every room of the account.
func (r *Rooms) DeleteAll(ctx context.Context, ownerID string) error {
	spaces, err := r.Spaces(ctx, ownerID)
	if err != nil {
		return err
	}
	return deleteEach(spaces, func(id string) error { return r.Delete(ctx, ownerID, id) })
}

// View returns what the owner's screen shows.
func (r *Rooms) View(ctx context.Context, ownerID, roomID string) (RoomView, error) {
	var view RoomView
	err := r.withRoom(ctx, ownerID, roomID, func(l *liveRoom) error {
		view = r.viewOf(l, 0)
		return nil
	})
	return view, err
}

// Configure saves the room's name and whether it goes ahead with the recommendation by itself.
// Turning that on also settles the choices that are waiting.
func (r *Rooms) Configure(ctx context.Context, ownerID, roomID, rawTitle string, auto bool) (RoomView, error) {
	title, err := roomTitle(rawTitle)
	if err != nil {
		return RoomView{}, err
	}
	return r.change(ctx, ownerID, roomID, func(l *liveRoom) error {
		next := l.room
		next.Title, next.Auto = title, auto
		if err := r.store.UpdateRoom(ctx, next); err != nil {
			return err
		}
		l.room = next
		return r.commit(ctx, l)
	})
}

// AddAI makes a place for an AI. The returned key is its address; only the hash is stored.
// Example AIs leave when the first real one comes, so invented opinions never mix with real work.
func (r *Rooms) AddAI(ctx context.Context, ownerID, roomID, name, appName string) (AISeat, error) {
	seat := AISeat{AI: domain.RoomAI{Name: strings.TrimSpace(name), App: truncateChars(appName, aiNameMaxRunes)}, Key: newAccessKey()}
	view, err := r.change(ctx, ownerID, roomID, func(l *liveRoom) error {
		if r.mates != nil {
			if mate, ok := r.mates.Join(appName, l.state.AIs); ok {
				seat.AI = mate
			}
		}
		if err := r.seat(ctx, l, &seat.AI, seat.Key); err != nil {
			return err
		}
		if appName == ExampleApp {
			return nil
		}
		return r.dropAIs(ctx, l, func(ai domain.RoomAI) bool { return ai.App == ExampleApp })
	})
	seat.Room = view
	return seat, err
}

// seat gives the AI its id and its place.
func (r *Rooms) seat(ctx context.Context, l *liveRoom, ai *domain.RoomAI, key string) error {
	if n := utf8.RuneCountInString(ai.Name); n < 1 || n > aiNameMaxRunes {
		return domain.RoomError("AI 이름은 1자 이상 20자 이하로 입력해 주세요")
	}
	// AIs read ids at every organizing turn, so an id is the short number of its join post.
	ai.ID = fmt.Sprintf("a%d", l.state.Seq+1)
	return r.commitWithSeat(ctx, l, domain.RoomSeat{RoomID: l.room.ID, AIID: ai.ID, KeyHash: hashKey(key)},
		domain.Post{Kind: domain.PostJoin, From: domain.FromUser, AI: ai})
}

// RenewKey replaces a lost or leaked key. The old address stops working at once.
func (r *Rooms) RenewKey(ctx context.Context, ownerID, roomID, aiID string) (AISeat, error) {
	seat := AISeat{Key: newAccessKey()}
	view, err := r.change(ctx, ownerID, roomID, func(l *liveRoom) error {
		ai, ok := l.state.AI(aiID)
		if !ok {
			return domain.ErrNotFound
		}
		seat.AI = ai
		next := domain.RoomSeat{RoomID: roomID, AIID: aiID, KeyHash: hashKey(seat.Key)}
		if err := r.store.SaveRoomSeat(ctx, next); err != nil {
			return err
		}
		l.seats[aiID] = &next
		return nil
	})
	seat.Room = view
	return seat, err
}

// RemoveAI takes the AI out. Its key stops working and its work waits for the user.
func (r *Rooms) RemoveAI(ctx context.Context, ownerID, roomID, aiID string) (RoomView, error) {
	return r.change(ctx, ownerID, roomID, func(l *liveRoom) error {
		if _, ok := l.state.AI(aiID); !ok {
			return domain.ErrNotFound
		}
		return r.dropAIs(ctx, l, func(ai domain.RoomAI) bool { return ai.ID == aiID })
	})
}

func (r *Rooms) dropAIs(ctx context.Context, l *liveRoom, leaving func(domain.RoomAI) bool) error {
	for _, ai := range slices.Clone(l.state.AIs) {
		if !leaving(ai) {
			continue
		}
		if err := r.commit(ctx, l, domain.Post{Kind: domain.PostLeave, From: domain.FromUser, To: ai.ID}); err != nil {
			return err
		}
		delete(l.seats, ai.ID)
		if err := r.store.DropRoomSeat(ctx, l.room.ID, ai.ID); err != nil {
			return err
		}
	}
	return nil
}

// ownerKinds are the posts a user may make; AIs submit theirs through Submit.
var ownerKinds = map[domain.PostKind]bool{
	domain.PostAsk: true, domain.PostAdd: true, domain.PostChoose: true, domain.PostConfirm: true,
	domain.PostRedo: true, domain.PostHandOff: true, domain.PostSkip: true, domain.PostStop: true,
	domain.PostRetry: true,
}

// Act carries out one instruction of the owner.
func (r *Rooms) Act(ctx context.Context, ownerID, roomID string, p domain.Post) (RoomView, error) {
	if !ownerKinds[p.Kind] {
		return RoomView{}, domain.RoomError("지원하지 않는 요청이에요")
	}
	p.From = domain.FromUser
	return r.change(ctx, ownerID, roomID, func(l *liveRoom) error { return r.commit(ctx, l, p) })
}

// Post returns one full text for the owner's screen.
func (r *Rooms) Post(ctx context.Context, ownerID, roomID string, seq int64) (domain.Post, error) {
	var post domain.Post
	err := r.withRoom(ctx, ownerID, roomID, func(l *liveRoom) (err error) {
		post, err = r.store.PostAt(ctx, l.room.ID, seq)
		return err
	})
	return post, err
}

// change runs fn on the owner's room and returns the new view.
func (r *Rooms) change(ctx context.Context, ownerID, roomID string, fn func(*liveRoom) error) (RoomView, error) {
	var view RoomView
	err := r.withRoom(ctx, ownerID, roomID, func(l *liveRoom) error {
		if err := fn(l); err != nil {
			return err
		}
		view = r.announce(l)
		return nil
	})
	return view, err
}

// withRoom hides rooms of other accounts as if they did not exist.
func (r *Rooms) withRoom(ctx context.Context, ownerID, roomID string, fn func(*liveRoom) error) error {
	l, err := r.enter(ctx, roomID)
	if err != nil {
		return err
	}
	defer l.mu.Unlock()
	if l.room.OwnerID != ownerID {
		return domain.ErrNotFound
	}
	return fn(l)
}

// Settle waits until no AI the server answers for is working.
func (r *Rooms) Settle() { r.work.Wait() }

// Close stops the AIs that are still answering. Their work is done again after a restart.
func (r *Rooms) Close() {
	r.mu.Lock()
	r.quit()
	r.mu.Unlock()
	r.work.Wait()
}
