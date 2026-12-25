package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"time"
)

// Submission is an AI's answer to one duty, whichever way it came in.
type Submission struct {
	Duty     string        `json:"duty"`
	Gist     string        `json:"gist"`
	Body     string        `json:"body"`
	Pass     bool          `json:"pass"`
	Blocked  bool          `json:"blocked"`
	Evidence []string      `json:"evidence"`
	Brief    *domain.Brief `json:"brief"`
}

// Check gives the AI everything it has to do now and marks it as picked up.
func (r *Rooms) Check(ctx context.Context, key string) (domain.Briefing, error) {
	var b domain.Briefing
	err := r.withSeat(ctx, key, func(l *liveRoom, seat *domain.RoomSeat) error {
		b = l.state.Briefing(seat.AIID)
		noted, err := r.visit(ctx, l, seat, len(b.Todo) > 0)
		if noted {
			r.announce(l, l.view()) // the owner sees the AI arrive and pick its work up
		}
		return err
	})
	return b, err
}

// Submit records the answer and returns what is next, so the AI never has to ask again.
// Sending the same answer twice is accepted once.
func (r *Rooms) Submit(ctx context.Context, key string, s Submission) (domain.Briefing, error) {
	var b domain.Briefing
	err := r.withSeat(ctx, key, func(l *liveRoom, seat *domain.RoomSeat) error {
		if err := r.commitSubmission(ctx, l, seat.AIID, s); err != nil {
			return err
		}
		b = l.state.Briefing(seat.AIID)
		if _, err := r.visit(ctx, l, seat, len(b.Todo) > 0); err != nil {
			return err
		}
		r.announce(l, l.view())
		return nil
	})
	return b, err
}

// ReadPost returns one full text, unless it is an opinion that is still secret.
func (r *Rooms) ReadPost(ctx context.Context, key string, seq int64) (domain.Post, error) {
	var post domain.Post
	err := r.withSeat(ctx, key, func(l *liveRoom, seat *domain.RoomSeat) (err error) {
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
func (r *Rooms) Ring(ctx context.Context, key string, wait time.Duration) (bool, error) {
	timer := time.NewTimer(wait)
	defer timer.Stop()
	for {
		var rings bool
		var changed chan struct{}
		err := r.withSeat(ctx, key, func(l *liveRoom, seat *domain.RoomSeat) error {
			rings, changed = l.state.Rings(*seat, r.now()), l.changed
			return nil
		})
		if err != nil || rings || wait <= 0 {
			return rings, err
		}
		select {
		case <-changed:
		case <-timer.C:
			return false, nil
		case <-ctx.Done():
			return false, ctx.Err()
		}
	}
}

func (r *Rooms) withSeat(ctx context.Context, key string, fn func(*liveRoom, *domain.RoomSeat) error) error {
	hash := hashKey(key)
	found, err := r.store.RoomSeatByKey(ctx, hash)
	if err != nil {
		return err
	}
	l, err := r.enter(ctx, found.RoomID)
	if err != nil {
		return err
	}
	defer l.mu.Unlock()
	seat := l.seats[found.AIID]
	if seat == nil || seat.KeyHash != hash { // removed or renewed in between
		return domain.ErrNotFound
	}
	return fn(l, seat)
}

// visit remembers that the AI came, and that it picked up its work. It reports whether that was news.
func (r *Rooms) visit(ctx context.Context, l *liveRoom, seat *domain.RoomSeat, pickedUp bool) (bool, error) {
	now := r.now().UTC()
	fresh := pickedUp && seat.ReadSeq < l.state.Seq
	if !fresh && now.Sub(seat.SeenAt) < seatTouchEvery {
		return false, nil
	}
	next := *seat
	next.SeenAt = now
	if pickedUp {
		next.ReadSeq, next.ReadAt = l.state.Seq, now
	}
	if err := r.store.TouchRoomSeat(ctx, next); err != nil {
		return false, err
	}
	*seat = next
	return true, nil
}

var submissionKinds = map[domain.DutyKind]domain.PostKind{
	domain.DutyOpinion:  domain.PostOpinion,
	domain.DutyRebut:    domain.PostRebut,
	domain.DutyOrganize: domain.PostBrief,
	domain.DutyJob:      domain.PostReport,
}

func (r *Rooms) commitSubmission(ctx context.Context, l *liveRoom, aiID string, s Submission) error {
	duty, ok := domain.ParseDutyID(s.Duty)
	if !ok {
		return domain.RoomError("할 일의 id를 그대로 입력해 주세요")
	}
	if !l.known(duty) {
		return domain.ErrDutyOver
	}
	err := r.commit(ctx, l, domain.Post{
		Kind: submissionKinds[duty.Kind], From: aiID, Ask: duty.Ask, Job: duty.Job,
		Gist: s.Gist, Body: s.Body, Pass: s.Pass, Blocked: s.Blocked, Evidence: s.Evidence, Brief: s.Brief,
	})
	if errors.Is(err, domain.ErrDutyOver) && l.answered(duty, aiID) {
		return nil
	}
	return err
}

// known reports whether the duty exists in its current round; only its owner is checked later.
func (l *liveRoom) known(d domain.Duty) bool {
	a := l.state.FindAsk(d.Ask)
	if a == nil || d.Kind != domain.DutyJob {
		return a != nil
	}
	return d.Job >= 1 && d.Job <= len(a.Jobs) && a.Jobs[d.Job-1].Round == d.Round
}

// answered reports whether this AI already did the duty, so a retry after a lost reply succeeds quietly.
func (l *liveRoom) answered(d domain.Duty, aiID string) bool {
	a := l.state.FindAsk(d.Ask) // known already found it
	switch d.Kind {
	case domain.DutyOpinion:
		return sameVoice(a.Opinions, aiID)
	case domain.DutyRebut:
		return sameVoice(a.Rebuts, aiID)
	case domain.DutyOrganize:
		return a.Decision != nil && a.Organizer == aiID
	case domain.DutyJob:
		return a.Jobs[d.Job-1].To == aiID && a.Jobs[d.Job-1].Report > 0
	}
	return false
}
