package app

import (
	"context"
	"errors"
	"log"
	"slices"
	"time"

	"ai-forum/internal/domain"
)

// RoomTurn is one duty handed to an AI the server answers for.
type RoomTurn struct {
	AI       domain.RoomAI
	Briefing domain.Briefing // exactly one duty
	Said     []Said          // the full texts behind the summaries in the briefing
	Files    []domain.File   // what it handed in before, when the work came back
	Before   []Earlier       // what was said before this
	Refused  string          // why its last answer was not accepted
}

// Said is one text of the discussion in full. These AIs have no tool to ask for it.
type Said struct {
	From string `json:"from"`
	Post int64  `json:"post"`
	Body string `json:"body"`
	// Files are there for the parts of shared work.
	Files []domain.File `json:"files,omitempty"`
}

// RoomPlayer answers for AIs the server can wake by itself: examples, and the ones on this PC (ADR-0029).
type RoomPlayer interface {
	Plays(app string) bool
	Play(ctx context.Context, turn RoomTurn) (Submission, error)
}

type (
	// explained is an error with a reason the owner can act on.
	explained interface{ Explain() string }
	// passing is an error that goes away by itself, like too many requests at once.
	passing interface{ Passing() bool }
)

// busyWaits is how long to wait before asking again after a passing error.
var busyWaits = []time.Duration{5 * time.Second, 20 * time.Second, time.Minute}

const (
	playTries   = 2 // one more chance after an answer that breaks the rules
	playTrouble = "답을 받지 못했어요. 잠시 뒤 다시 시도해 주세요."
)

// roomRun is one answer on its way.
type roomRun struct {
	duty   domain.Duty
	since  time.Time
	cancel context.CancelFunc
}

func (r *Rooms) playerOf(ai domain.RoomAI) RoomPlayer {
	for _, p := range r.players {
		if p.Plays(ai.App) {
			return p
		}
	}
	return nil
}

// cancelRuns stops the answers for work that is gone or has changed, all of them when needed is nil.
func (l *liveRoom) cancelRuns(needed func(ai string) []domain.Duty) {
	for ai, run := range l.runs {
		if needed == nil || !slices.Contains(needed(ai), run.duty) {
			run.cancel()
			delete(l.runs, ai) // its late answer finds that it was replaced
		}
	}
}

// wake starts every AI that has work and does nothing yet, one duty at a time. The room is locked
// here, but never while an AI thinks.
func (r *Rooms) wake(l *liveRoom) {
	if len(r.players) == 0 {
		return
	}
	l.cancelRuns(l.state.Duties)
	for _, ai := range l.state.AIs {
		player := r.playerOf(ai)
		if player == nil || l.runs[ai.ID] != nil {
			continue
		}
		if duties := l.state.Duties(ai.ID); len(duties) > 0 {
			turn := RoomTurn{AI: ai, Briefing: l.state.Briefing(ai.ID, nil, r.now())}
			turn.Briefing.Todo = turn.Briefing.Todo[:1]
			turn.Said = append(l.saidBefore(duties[0]), l.parts(duties[0])...)
			turn.Before = l.earlier(duties[0].Ask)
			r.start(l, player, turn, &roomRun{duty: duties[0], since: r.now().UTC()})
		}
	}
}

// start refuses once the server is stopping, so Close never misses a run.
func (r *Rooms) start(l *liveRoom, player RoomPlayer, turn RoomTurn, run *roomRun) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.alive.Err() != nil {
		return
	}
	var ctx context.Context
	ctx, run.cancel = context.WithCancel(r.alive)
	l.runs[turn.AI.ID] = run
	roomID := l.room.ID
	r.work.Go(func() {
		defer run.cancel()
		r.play(ctx, roomID, player, turn, run)
	})
}

// play asks until the answer is accepted, or records why there is none.
func (r *Rooms) play(ctx context.Context, roomID string, player RoomPlayer, turn RoomTurn, run *roomRun) {
	turn.Said = r.inFull(ctx, roomID, turn.Said)
	turn.Files = r.handedIn(ctx, roomID, run.duty)
	turn.Before = r.withLastInFull(ctx, roomID, turn.Before)
	for try := 1; ; try++ {
		answer, err := r.patiently(ctx, player, turn)
		if ctx.Err() != nil {
			return
		}
		answer.Duty = run.duty.ID()
		refused := r.settleRun(ctx, roomID, turn.AI.ID, run, answer, err, try == playTries)
		if refused == "" {
			return
		}
		turn.Refused = refused
	}
}

// patiently asks again while the only thing wrong is that too much was asked at once.
func (r *Rooms) patiently(ctx context.Context, player RoomPlayer, turn RoomTurn) (Submission, error) {
	for _, wait := range busyWaits {
		answer, err := player.Play(ctx, turn)
		var busy passing
		if !errors.As(err, &busy) || !busy.Passing() {
			return answer, err
		}
		select {
		case <-r.after(wait):
		case <-ctx.Done():
			return Submission{}, ctx.Err()
		}
	}
	return player.Play(ctx, turn)
}

// settleRun takes one answer. It returns what was wrong with it when the AI may try again.
func (r *Rooms) settleRun(ctx context.Context, roomID, aiID string, run *roomRun, answer Submission, failure error, last bool) string {
	l, err := r.enter(ctx, roomID)
	if err != nil {
		return "" // the room is gone, or the store is: the next look at the room starts over
	}
	defer l.mu.Unlock()
	if l.runs[aiID] != run {
		return ""
	}
	// Out of the way first: accepting the answer starts the AI's next work.
	delete(l.runs, aiID)
	if failure == nil {
		failure = r.commitSubmission(ctx, l, aiID, answer)
		var refusal domain.RoomError
		if errors.As(failure, &refusal) && !last {
			l.runs[aiID] = run
			return refusal.Error()
		}
	}
	if failure != nil && !errors.Is(failure, domain.ErrDutyOver) {
		log.Printf("room AI %s could not answer %s: %v", aiID, run.duty.ID(), failure)
		_ = r.commit(ctx, l, troubleOf(aiID, run.duty, failure))
	}
	r.announce(l)
	return ""
}

// troubleOf turns a failed answer into the post that keeps the room going (FORUM-014).
func troubleOf(aiID string, d domain.Duty, failure error) domain.Post {
	reason := playTrouble
	var known explained
	if errors.As(failure, &known) {
		reason = known.Explain()
	}
	return domain.Post{Kind: domain.PostFail, From: aiID, Ask: d.Ask, Job: d.Job, Gist: clip(reason, domain.GistMaxRunes)}
}

// saidBefore lists what has a longer text and is open to everyone by the time of this work.
func (l *liveRoom) saidBefore(d domain.Duty) []Said {
	a := l.state.FindAsk(d.Ask)
	if d.Kind == domain.DutyLead {
		return nil
	}
	if d.Kind == domain.DutyOpinion {
		return nil // nobody sees another opinion before giving one
	}
	voices := a.Opinions
	if d.Kind != domain.DutyRebut {
		voices = slices.Concat(voices, a.Rebuts)
	}
	var out []Said
	for _, v := range voices {
		if v.More && !v.Pass {
			out = append(out, Said{From: l.state.Names[v.AI], Post: v.Seq})
		}
	}
	return out
}

// inFull reads the texts. One that cannot be read is left out: the briefing still has its summary.
func (r *Rooms) inFull(ctx context.Context, roomID string, said []Said) []Said {
	out := make([]Said, 0, len(said))
	for _, s := range said {
		if post, err := r.store.PostAt(ctx, roomID, s.Post); err == nil {
			s.Body, s.Files = post.Body, within(post.Files, partsBytes)
			out = append(out, s)
		}
	}
	return out
}

// handedIn finds the files of the report this work was sent back for.
func (r *Rooms) handedIn(ctx context.Context, roomID string, d domain.Duty) []domain.File {
	if d.Kind != domain.DutyJob || d.Round == 0 {
		return nil
	}
	l, err := r.enter(ctx, roomID)
	if err != nil {
		return nil
	}
	defer l.mu.Unlock()
	a := l.state.FindAsk(d.Ask)
	if a == nil || d.Job > len(a.Jobs) || len(a.Jobs[d.Job-1].Files) == 0 {
		return nil
	}
	post, err := r.store.PostAt(ctx, roomID, a.Jobs[d.Job-1].Report)
	if err != nil {
		return nil
	}
	return post.Files
}
