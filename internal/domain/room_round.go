package domain

import "slices"

// The rounds of one discussion: opinions given blind, one rebuttal each, replies between the two sides
// of a dispute, one brief (FORUM-008).

func (a *Ask) enter(stage AskStage, p Post) {
	a.Stage, a.StageAt, a.Since = stage, p.At, p.Seq
	if stage != AskOpinion && a.heard == 0 {
		a.heard = p.Seq
	}
	if stage != AskOpinion && stage != AskRebut && a.argued == 0 {
		a.argued = p.Seq
	}
}

func (a *Ask) voices() *[]Voice {
	if a.Stage == AskRebut {
		return &a.Rebuts
	}
	return &a.Opinions
}

// Missing lists the AIs the current stage still waits for.
func (a *Ask) Missing() []string {
	if a.Stuck {
		return nil
	}
	switch a.Stage {
	case AskBrief:
		return []string{a.Organizer}
	case AskReply:
		return slices.DeleteFunc(slices.Clone(a.Crew), func(id string) bool { return len(a.Points.OwedBy(id)) == 0 })
	case AskOpinion, AskRebut:
		var out []string
		for _, id := range a.Crew {
			if !spoke(*a.voices(), id) {
				out = append(out, id)
			}
		}
		return out
	default:
		return nil
	}
}

func (a *Ask) owes(ai string) bool { return slices.Contains(a.Missing(), ai) }

// CanSkip reports whether the discussion can go on without the missing AIs.
func (a *Ask) CanSkip() bool {
	if a.Stuck {
		return false
	}
	switch a.Stage {
	case AskOpinion:
		return len(a.Opinions) > 0
	case AskRebut, AskReply:
		return true
	case AskBrief:
		return len(a.Crew) > 1
	default:
		return false
	}
}

// tooLate reports whether this AI's opinion comes after its round, but before the brief is written.
// It joins the others' as one more view: no stage is reopened and nobody is woken for it.
func (a *Ask) tooLate(ai string) bool {
	return (a.Stage == AskRebut || a.Stage == AskReply || a.Stage == AskBrief) &&
		slices.Contains(a.late, ai) && !spoke(a.Opinions, ai)
}

// dismiss takes AIs out of this ask and goes on without them.
func (a *Ask) dismiss(p Post, ais ...string) {
	gone := func(id string) bool { return slices.Contains(ais, id) }
	a.Crew = slices.DeleteFunc(slices.Clone(a.Crew), gone)
	a.late = append(slices.Clone(a.late), ais...)
	if a.Stage == AskBrief && gone(a.Organizer) {
		a.Organizer = ""
	}
	a.advance(p)
}

// advance moves to the next stage once nobody is missing.
func (a *Ask) advance(p Post) {
	switch a.Stage {
	case AskOpinion, AskRebut, AskReply, AskBrief:
	default:
		return
	}
	if len(a.Crew) == 0 {
		a.Stopped = true
		a.enter(AskClosed, p)
		return
	}
	if a.Stage == AskOpinion && len(a.Missing()) == 0 {
		a.enter(AskRebut, p)
		if len(a.Crew) == 1 { // nobody to disagree with
			a.enter(AskBrief, p)
		}
	}
	if a.Stage == AskRebut && len(a.Missing()) == 0 {
		a.enter(AskReply, p)
	}
	if a.Stage == AskReply && len(a.Missing()) == 0 { // at once, when nothing is in dispute
		a.enter(AskBrief, p)
	}
	if a.Stage == AskBrief && a.Organizer == "" {
		a.Organizer = a.nextOrganizer(p.From)
		a.Since, a.StageAt = p.Seq, p.At
	}
}

// nextOrganizer prefers the AI that just closed the stage: it is awake, so nobody has to be woken.
func (a *Ask) nextOrganizer(closer string) string {
	if slices.Contains(a.Crew, closer) {
		return closer
	}
	for _, v := range slices.Backward(slices.Concat(a.Opinions, a.Rebuts)) {
		if slices.Contains(a.Crew, v.AI) {
			return v.AI
		}
	}
	return a.Crew[0]
}

func (a *Ask) closeIfDone(p Post) {
	if !slices.ContainsFunc(a.Jobs, func(j Job) bool { return j.Status != JobDone }) {
		a.enter(AskClosed, p)
	}
}

func spoke(voices []Voice, ai string) bool {
	return slices.ContainsFunc(voices, func(v Voice) bool { return v.AI == ai })
}
