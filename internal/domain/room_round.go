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
	case AskLead:
		return []string{a.Lead}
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

// gather makes everyone in the room who is not coming later the crew.
func (a *Ask) gather(ais []RoomAI) {
	var here, later []string
	for _, ai := range ais {
		if slices.Contains(a.Later, ai.ID) {
			later = append(later, ai.ID)
		} else {
			here = append(here, ai.ID)
		}
	}
	if len(here) == 0 { // so there is nobody to go first
		here, later = later, nil
	}
	a.Crew, a.Later = here, later
}

// goOnWithout stops waiting for AIs, but still welcomes the view of those that gave none yet.
func (a *Ask) goOnWithout(p Post, ais ...string) {
	a.Later = slices.Clone(a.Later)
	for _, ai := range ais {
		if !spoke(a.Opinions, ai) {
			a.Later = append(a.Later, ai)
		}
	}
	a.dismiss(p, ais...)
}

// dismiss takes AIs out of the discussion and goes on.
func (a *Ask) dismiss(p Post, ais ...string) {
	gone := func(id string) bool { return slices.Contains(ais, id) }
	a.Crew = slices.DeleteFunc(slices.Clone(a.Crew), gone)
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

// joinLate adds the view of an AI nobody waited for. No stage is reopened and nobody is woken for it,
// unless the discussion was stuck: then this AI carries it on.
func (a *Ask) joinLate(voice Voice, p Post) {
	a.Later = without(a.Later, p.From)
	voice.After = a.Decision != nil
	a.Opinions = append(a.Opinions, voice)
	if a.Stuck && !voice.Pass {
		a.Stuck, a.Crew, a.Organizer = false, []string{p.From}, ""
		a.Since, a.StageAt = p.Seq, p.At
		a.advance(p)
	}
}

func lateView(v Voice) bool { return v.After && !v.Pass }

// reconsider has the brief written again, with the views that came after it (FORUM-016).
func (a *Ask) reconsider(p Post) {
	a.Opinions = slices.Clone(a.Opinions)
	for i := range a.Opinions {
		a.Opinions[i].After = false
	}
	a.Decision, a.Plans, a.Organizer = nil, nil, ""
	a.enter(AskBrief, p)
	a.advance(p)
}

func without(ais []string, ai string) []string {
	return slices.DeleteFunc(slices.Clone(ais), func(id string) bool { return id == ai })
}

func (a *Ask) closeIfDone(p Post) {
	if !slices.ContainsFunc(a.Jobs, func(j Job) bool { return j.Status != JobDone }) {
		a.enter(AskClosed, p)
	}
}

func spoke(voices []Voice, ai string) bool {
	return slices.ContainsFunc(voices, func(v Voice) bool { return v.AI == ai })
}
