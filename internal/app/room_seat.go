package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"slices"
	"strconv"
	"time"
)

// Look is what an AI brings when it looks at its work.
type Look struct {
	Seen domain.Seen `json:"seen"`
	// Wait holds the answer while the discussion goes on, until there is work (ADR-0026).
	Wait bool `json:"-"`
}

// Submission is an AI's answer to one duty, whichever way it came in.
type Submission struct {
	Look
	Duty     string        `json:"duty"`
	Gist     string        `json:"gist"`
	Body     string        `json:"body"`
	On       int64         `json:"on"`
	Pass     bool          `json:"pass"`
	Blocked  bool          `json:"blocked"`
	Evidence []string      `json:"evidence"`
	Brief    *domain.Brief `json:"brief"`
	Files    []domain.File `json:"files"`
}

// LookMaxWait is the longest one answer is held. Apps give up on a call that takes much longer.
const LookMaxWait = 25 * time.Second

// Check gives the AI what it has to do now, as far as it has not seen it, and marks it as picked up.
func (r *Rooms) Check(ctx context.Context, key string, look Look) (domain.Briefing, error) {
	var b domain.Briefing
	wait := LookMaxWait
	if !look.Wait {
		wait = 0
	}
	err := r.watch(ctx, key, wait, func(l *liveRoom, seat *domain.RoomSeat) (bool, error) {
		b = l.state.Briefing(seat.AIID, look.Seen, r.now())
		noted, err := r.visit(ctx, l, seat, len(b.Todo) > 0)
		if noted {
			r.announce(l) // the owner sees the AI arrive and pick its work up
		}
		return b.Next != domain.NextWait, err
	})
	return b, err
}

// Submit records the answer and returns what is next, so the AI never has to ask again.
// Sending the same answer twice is accepted once.
func (r *Rooms) Submit(ctx context.Context, key string, s Submission) (domain.Briefing, error) {
	err := r.withSeat(ctx, key, func(l *liveRoom, seat *domain.RoomSeat) error {
		if err := r.commitSubmission(ctx, l, seat.AIID, s); err != nil {
			return err
		}
		r.announce(l)
		return nil
	})
	if err != nil {
		return domain.Briefing{}, err
	}
	return r.Check(ctx, key, s.Look)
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
func (r *Rooms) Ring(ctx context.Context, key string, wait time.Duration) (rings bool, err error) {
	err = r.watch(ctx, key, wait, func(l *liveRoom, seat *domain.RoomSeat) (bool, error) {
		rings = l.state.Rings(*seat, r.now())
		return rings, nil
	})
	return rings, err
}

// hold counts one more open answer of this seat, or returns nil when it has too many. The room is locked.
func (l *liveRoom) hold(aiID string) (release func()) {
	if l.held[aiID] >= maxHeld {
		return nil
	}
	l.held[aiID]++
	return func() {
		l.mu.Lock()
		defer l.mu.Unlock()
		if l.held[aiID]--; l.held[aiID] <= 0 {
			delete(l.held, aiID)
		}
	}
}

// maxHeld is how many answers one seat may keep open. A key that leaks, or an app that retries without
// closing, must not use up the server (COST-002); one more is answered at once.
const maxHeld = 4

// watch looks once, and again after every change in the room until look is satisfied or time is up.
func (r *Rooms) watch(ctx context.Context, key string, wait time.Duration, look func(*liveRoom, *domain.RoomSeat) (bool, error)) error {
	var timeUp <-chan time.Time
	var release func()
	defer func() {
		if release != nil {
			release()
		}
	}()
	for {
		var satisfied bool
		var changed chan struct{}
		err := r.withSeat(ctx, key, func(l *liveRoom, seat *domain.RoomSeat) (err error) {
			changed = l.changed
			satisfied, err = look(l, seat)
			if release == nil && !satisfied && wait > 0 {
				if release = l.hold(seat.AIID); release == nil {
					wait = 0
				}
			}
			return err
		})
		if err != nil || satisfied || wait <= 0 {
			return err
		}
		if timeUp == nil {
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
	domain.DutyReply:    domain.PostReply,
	domain.DutyOrganize: domain.PostBrief,
	domain.DutyJob:      domain.PostReport,
}

func (r *Rooms) commitSubmission(ctx context.Context, l *liveRoom, aiID string, s Submission) error {
	duty, ok := domain.ParseDutyID(s.Duty)
	if !ok {
		return domain.RoomError("할 일의 id를 그대로 입력해 주세요")
	}
	on := s.On
	switch duty.Kind {
	case domain.DutyReply:
		on = duty.Point
	case domain.DutyRebut:
		if on == 0 && !s.Pass {
			on = l.onlyOpinionBut(duty.Ask, aiID)
		}
	}
	err := domain.ErrDutyOver
	if l.current(duty) {
		err = r.commit(ctx, l, domain.Post{
			Kind: submissionKinds[duty.Kind], From: aiID, Ask: duty.Ask, Job: duty.Job, On: on,
			Gist: s.Gist, Body: s.Body, Pass: s.Pass, Blocked: s.Blocked, Evidence: s.Evidence, Brief: s.Brief, Files: s.Files,
		})
	}
	if errors.Is(err, domain.ErrDutyOver) && l.answered(duty, aiID) {
		return nil
	}
	return err
}

// onlyOpinionBut finds what a rebuttal must be about when there is just one other opinion.
func (l *liveRoom) onlyOpinionBut(ask int64, aiID string) int64 {
	a := l.state.FindAsk(ask)
	if a == nil {
		return 0
	}
	others := slices.DeleteFunc(slices.Clone(a.Opinions), func(v domain.Voice) bool { return v.AI == aiID || v.Pass })
	if len(others) != 1 {
		return 0
	}
	return others[0].Seq
}

// dispute returns the point a reply is about.
func dispute(a *domain.Ask, d domain.Duty) (domain.Point, bool) {
	return a.Points.Point(strconv.FormatInt(d.Point, 10))
}

// current reports whether the duty exists in its current round; only its owner is checked later.
func (l *liveRoom) current(d domain.Duty) bool {
	a := l.state.FindAsk(d.Ask)
	if a == nil {
		return false
	}
	switch d.Kind {
	case domain.DutyJob:
		return d.Job >= 1 && d.Job <= len(a.Jobs) && a.Jobs[d.Job-1].Round == d.Round
	case domain.DutyReply:
		p, ok := dispute(a, d)
		return ok && p.Moves == d.Round
	default:
		return true
	}
}

// answered reports whether this AI already did the duty, so a retry after a lost reply succeeds quietly.
func (l *liveRoom) answered(d domain.Duty, aiID string) bool {
	a := l.state.FindAsk(d.Ask)
	if a == nil {
		return false
	}
	switch d.Kind {
	case domain.DutyOpinion:
		return sameVoice(a.Opinions, aiID)
	case domain.DutyRebut:
		return sameVoice(a.Rebuts, aiID)
	case domain.DutyReply:
		// The two sides take turns, starting with the one that was disputed.
		p, ok := dispute(a, d)
		turn := []string{p.Against, p.RaisedBy}[d.Round&1]
		return ok && p.Moves > d.Round && turn == aiID
	case domain.DutyOrganize:
		return a.Decision != nil && a.Organizer == aiID
	case domain.DutyJob:
		return d.Job >= 1 && d.Job <= len(a.Jobs) && a.Jobs[d.Job-1].Round == d.Round &&
			a.Jobs[d.Job-1].To == aiID && a.Jobs[d.Job-1].Report > 0
	}
	return false
}
