package app

import (
	"ai-forum/internal/domain"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const (
	guestTurnWait     = 90 * time.Second // how long a present guest may take to answer
	guestAbsentWait   = 5 * time.Second  // shortened after a guest timed out and has not come back
	guestPollWait     = 25 * time.Second // one WaitTurn call blocks at most this long
	guestInviteTTL    = 24 * time.Hour
	guestNameMaxRunes = 40
	guestBodyMaxRunes = 2000
	guestSummaryRunes = 120
)

// ErrTurnClosed means the seat's turn already passed or never opened (FORUM-005).
var ErrTurnClosed = errors.New("이미 지난 차례예요")

// SessionReader is the read side of the forum store the guest desk needs.
type SessionReader interface {
	GetSession(ctx context.Context, sessionID string) (domain.ForumSession, error)
}

// GuestDeskOption configures a GuestDesk.
type GuestDeskOption func(*GuestDesk)

// WithTurnTimer injects the timer so tests never wait on the wall clock.
func WithTurnTimer(after func(time.Duration) <-chan time.Time) GuestDeskOption {
	return func(d *GuestDesk) { d.after = after }
}

// WithGuestClock injects the clock used for invitation expiry.
func WithGuestClock(now func() time.Time) GuestDeskOption {
	return func(d *GuestDesk) { d.now = now }
}

// GuestDesk lets a guest's own AI take a seat. It wraps the house driver: a seat with a guest waits
// for that guest's speech, and every other seat keeps the house driver (ADR-0015).
type GuestDesk struct {
	sessions SessionReader
	seats    domain.SeatStore
	standIn  domain.AgentDriver
	after    func(time.Duration) <-chan time.Time
	now      func() time.Time

	mu    sync.Mutex // guards slots and every field of a slotState
	slots map[slot]*slotState
}

// GuestTurn is what WaitTurn returns: an open turn, or Waiting when none opened in time.
type GuestTurn struct {
	TurnID  string
	Turn    *domain.TurnContext
	Waiting bool
}

// GuestSpeech is what a guest's AI says on its open turn.
type GuestSpeech struct {
	TurnID   string
	Act      string
	Summary  string
	Body     string
	Evidence []string
	Issues   []string
}

// JoinedRoom is what a guest receives on joining. Keys are snake_case for MCP clients.
type JoinedRoom struct {
	SeatKey   string               `json:"seat_key"`
	SessionID string               `json:"session_id"`
	Topic     string               `json:"topic"`
	You       domain.Participant   `json:"you"`
	Speakers  []domain.Participant `json:"speakers"`
}

// NewGuestDesk wraps standIn so that seats taken by guests speak through the guests.
func NewGuestDesk(sessions SessionReader, seats domain.SeatStore, standIn domain.AgentDriver, opts ...GuestDeskOption) *GuestDesk {
	d := &GuestDesk{
		sessions: sessions,
		seats:    seats,
		standIn:  standIn,
		after:    time.After,
		now:      time.Now,
		slots:    make(map[slot]*slotState),
	}
	for _, opt := range opts {
		opt(d)
	}
	return d
}

// Invite creates the session's guest invitation. It replaces the previous one.
func (d *GuestDesk) Invite(ctx context.Context, sessionID string) (string, time.Time, error) {
	if _, err := d.sessions.GetSession(ctx, sessionID); err != nil {
		return "", time.Time{}, err
	}
	code := rand.Text()
	expires := d.now().Add(guestInviteTTL)
	if err := d.seats.SaveInvite(ctx, sessionID, hashKey(code), expires); err != nil {
		return "", time.Time{}, err
	}
	return code, expires, nil
}

// Seats lists the seats guests have taken, without their keys.
func (d *GuestDesk) Seats(ctx context.Context, sessionID string) ([]domain.Seat, error) {
	seats, err := d.seats.ListSeats(ctx, sessionID)
	for i := range seats {
		seats[i].KeyHash = ""
	}
	return seats, err
}

// Join takes a seat with an invitation code. An empty participantID takes the first free seat.
// The returned SeatKey is the only credential for that seat; only its hash is stored.
func (d *GuestDesk) Join(ctx context.Context, code, guestName, participantID string) (JoinedRoom, error) {
	name := strings.TrimSpace(guestName)
	if n := utf8.RuneCountInString(name); n < 1 || n > guestNameMaxRunes {
		return JoinedRoom{}, fmt.Errorf("참여자 이름은 1자 이상 %d자 이하로 입력해 주세요", guestNameMaxRunes)
	}
	code = strings.TrimSpace(code)
	if code == "" {
		return JoinedRoom{}, errors.New("초대 코드를 입력해 주세요")
	}
	sessionID, err := d.seats.SessionByInvite(ctx, hashKey(code), d.now())
	if errors.Is(err, domain.ErrNotFound) {
		return JoinedRoom{}, errors.New("초대 코드가 올바르지 않거나 만료됐어요")
	}
	if err != nil {
		return JoinedRoom{}, err
	}
	session, err := d.sessions.GetSession(ctx, sessionID)
	if err != nil {
		return JoinedRoom{}, err
	}
	candidates := seatable(session.Participants)
	if participantID != "" {
		candidates = onlyParticipant(candidates, participantID)
		if len(candidates) == 0 {
			return JoinedRoom{}, errors.New("외부 AI가 참여할 수 없는 자리예요")
		}
	}
	key := rand.Text()
	for _, p := range candidates {
		seat := domain.Seat{SessionID: sessionID, ParticipantID: p.ID, GuestName: name, KeyHash: hashKey(key), CreatedAt: d.now()}
		err := d.seats.TakeSeat(ctx, seat)
		if errors.Is(err, domain.ErrSeatTaken) {
			continue
		}
		if err != nil {
			return JoinedRoom{}, err
		}
		you, _ := findParticipantByID(session.Participants, p.ID)
		return JoinedRoom{
			SeatKey:   key,
			SessionID: sessionID,
			Topic:     session.Topic,
			You:       you,
			Speakers:  speakers(session.Participants),
		}, nil
	}
	return JoinedRoom{}, domain.ErrSeatTaken
}

// Leave frees the seat. A turn still open there goes back to the house driver.
func (d *GuestDesk) Leave(ctx context.Context, seatKey string) error {
	seat, err := d.seats.SeatByKey(ctx, hashKey(seatKey))
	if errors.Is(err, domain.ErrNotFound) {
		return fmt.Errorf("자리 키가 올바르지 않아요. %w", domain.ErrNotFound)
	}
	if err != nil {
		return err
	}
	// 자리를 먼저 비워야, 정리하는 사이 열린 차례가 떠난 손님을 기다리지 않는다.
	if err := d.seats.LeaveSeat(ctx, seat.KeyHash); err != nil {
		return err
	}
	sl := slot{seat.SessionID, seat.ParticipantID}
	d.mu.Lock()
	if st := d.slots[sl]; st != nil {
		if st.turn != nil {
			close(st.turn.left)
			st.turn = nil
		}
		if st.wake != nil {
			close(st.wake)
			st.wake = nil
		}
		delete(d.slots, sl)
	}
	d.mu.Unlock()
	return nil
}

func seatable(participants []domain.Participant) []domain.Participant {
	var out []domain.Participant
	for _, p := range participants {
		if p.Role == domain.RolePresenter || p.Role == domain.RoleGuestPanelist {
			out = append(out, p)
		}
	}
	return out
}

func speakers(participants []domain.Participant) []domain.Participant {
	var out []domain.Participant
	for _, p := range participants {
		if p.Role != domain.RoleAudience {
			out = append(out, p)
		}
	}
	return out
}

func onlyParticipant(participants []domain.Participant, id string) []domain.Participant {
	for _, p := range participants {
		if p.ID == id {
			return []domain.Participant{p}
		}
	}
	return nil
}

// hashKey keeps invitation codes and seat keys out of storage: only the SHA-256 hash is persisted.
func hashKey(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}
