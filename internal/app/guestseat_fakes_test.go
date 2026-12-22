package app

import (
	"ai-forum/internal/domain"
	"context"
	"sync"
	"time"
)

// memSeatStore is an in-memory domain.SeatStore with the same rules as the SQLite adapter.
type memSeatStore struct {
	mu     sync.Mutex
	codes  map[string]string
	expiry map[string]time.Time
	seats  []domain.Seat
}

func newMemSeatStore() *memSeatStore {
	return &memSeatStore{codes: map[string]string{}, expiry: map[string]time.Time{}}
}

func (m *memSeatStore) SaveInvite(_ context.Context, sessionID, inviteHash string, expires time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	for hash, sid := range m.codes {
		if sid == sessionID {
			delete(m.codes, hash)
		}
	}
	m.codes[inviteHash] = sessionID
	m.expiry[inviteHash] = expires
	return nil
}

func (m *memSeatStore) SessionByInvite(_ context.Context, inviteHash string, now time.Time) (string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	sid, ok := m.codes[inviteHash]
	if !ok || !now.Before(m.expiry[inviteHash]) {
		return "", domain.ErrNotFound
	}
	return sid, nil
}

func (m *memSeatStore) TakeSeat(_ context.Context, seat domain.Seat) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, s := range m.seats {
		if (s.SessionID == seat.SessionID && s.ParticipantID == seat.ParticipantID) || s.KeyHash == seat.KeyHash {
			return domain.ErrSeatTaken
		}
	}
	m.seats = append(m.seats, seat)
	return nil
}

func (m *memSeatStore) LeaveSeat(_ context.Context, keyHash string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	for i, s := range m.seats {
		if s.KeyHash == keyHash {
			m.seats = append(m.seats[:i], m.seats[i+1:]...)
			return nil
		}
	}
	return domain.ErrNotFound
}

func (m *memSeatStore) SeatByKey(_ context.Context, keyHash string) (domain.Seat, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, s := range m.seats {
		if s.KeyHash == keyHash {
			return s, nil
		}
	}
	return domain.Seat{}, domain.ErrNotFound
}

func (m *memSeatStore) ListSeats(_ context.Context, sessionID string) ([]domain.Seat, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.Seat
	for _, s := range m.seats {
		if s.SessionID == sessionID {
			out = append(out, s)
		}
	}
	return out, nil
}
