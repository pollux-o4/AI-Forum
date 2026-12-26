package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"slices"
	"strconv"
)

// Look is what an AI brings when it looks at its work.
type Look struct {
	Seen SeenRooms `json:"seen"`
	// Wait holds the answer while a discussion goes on, until there is work (ADR-0026).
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
	// Jobs shares the work and Discuss opens a discussion. Only a lead does either.
	Jobs    []domain.JobPlan `json:"jobs"`
	Discuss bool             `json:"discuss"`
}

// visit remembers that the AI came, and that it picked up its work. It reports whether that was news.
func (r *Rooms) visit(ctx context.Context, l *liveRoom, seat *domain.RoomSeat, pickedUp bool) (bool, error) {
	now := r.now().UTC()
	// 가져간 때는 늘 적는다. 여러 방을 차례로 주는 순서가 이 값에서 나온다(FORUM-015).
	if !pickedUp && now.Sub(seat.SeenAt) < seatTouchEvery {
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
	domain.DutyReview:   domain.PostOpinion,
	domain.DutyRebut:    domain.PostRebut,
	domain.DutyReply:    domain.PostReply,
	domain.DutyOrganize: domain.PostBrief,
	domain.DutyJob:      domain.PostReport,
	domain.DutyLead:     domain.PostTake,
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
			Jobs: s.Jobs, Discuss: s.Discuss,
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
	case domain.DutyOpinion, domain.DutyReview:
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
