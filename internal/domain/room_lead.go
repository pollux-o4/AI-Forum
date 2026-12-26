package domain

import (
	"slices"
	"strings"
	"unicode/utf8"
)

// Whoever is here takes what the user says at once, and decides how much help it needs (FORUM-017):
// answer it, share the work, or open a discussion.

// answerMaxRunes is how much of a report is shown as it is. Longer ones are fetched when asked for.
const answerMaxRunes = 1500

// take records what the lead decided.
func (s *RoomState) take(p Post) error {
	a, err := s.openAsk(p)
	if err != nil {
		return err
	}
	if a.Stage != AskLead || a.Lead != p.From {
		return ErrDutyOver
	}
	if strings.TrimSpace(p.Gist) == "" {
		return RoomError("사용자에게 할 말을 한 문장(gist)으로 입력해 주세요")
	}
	if len(p.Jobs) > MaxOptionJobs {
		return RoomError("할 일은 4개까지 나눌 수 있어요")
	}
	for _, j := range p.Jobs {
		if err := s.checkPlan(j); err != nil {
			return err
		}
	}
	if a.Named != "" && !p.Discuss && !slices.ContainsFunc(p.Jobs, func(j JobPlan) bool { return j.To == a.Named }) {
		return RoomError("사용자가 부른 AI(" + a.Named + ")의 할 일을 jobs에 하나 넣어 주세요")
	}
	names, err := fileNames(p.Files)
	if err != nil {
		return err
	}
	if p.Discuss || len(p.Jobs) > 0 {
		a.Says = &Voice{AI: p.From, Seq: p.Seq, Gist: p.Gist}
	}
	switch {
	case p.Discuss:
		a.discuss(s.AIs, p)
	case len(p.Jobs) > 0:
		for _, plan := range p.Jobs {
			a.Jobs = append(a.Jobs, Job{JobPlan: plan, Status: JobAssigned, Since: p.Seq})
		}
		a.enter(AskWork, p)
	default:
		j := Job{JobPlan: JobPlan{To: p.From, Title: a.Text}}
		j.handIn(p, names)
		if j.Status = JobDone; p.Blocked {
			j.Status = JobBlocked
		}
		a.Jobs = []Job{j}
		a.enter(AskWork, p)
		a.closeIfDone(p)
	}
	return nil
}

// discuss asks everyone who is here for a view first, as when the user asks a room without a lead.
func (a *Ask) discuss(ais []RoomAI, p Post) {
	a.Later = a.away
	a.gather(ais)
	a.enter(AskOpinion, p)
	a.advance(p) // ends the ask when the room is empty
}

// nextLead passes the ask on when the one that had it cannot answer. It reports whether anyone is left.
func (a *Ask) nextLead(p Post) bool {
	i := slices.Index(a.leads, a.Lead)
	if i+1 >= len(a.leads) {
		return false
	}
	a.Lead = a.leads[i+1]
	a.Since, a.StageAt = p.Seq, p.At
	return true
}

// dropLead forgets an AI that left the room. Without any lead the room talks it over by itself.
func (a *Ask) dropLead(ais []RoomAI, p Post) {
	had := a.Lead == p.To
	passed := had && a.nextLead(p)
	a.leads = without(a.leads, p.To)
	switch {
	case !had || passed || a.Stage != AskLead:
	case len(a.leads) > 0: // those before it could not answer
		a.Stuck = true
		a.Lead = a.leads[0]
	default:
		a.Lead, a.Stuck = "", false
		a.discuss(ais, p)
	}
}

// combine has the lead make one result out of the parts, once nobody who is here still works on one.
// Parts of AIs that are away come later and stand on their own.
func (s *RoomState) combine(a *Ask, p Post) {
	if _, here := s.AI(a.Lead); !here || a.Says == nil || a.Decision != nil {
		return
	}
	parts := 0
	for _, j := range a.Jobs {
		switch {
		case j.Combines:
			return
		case slices.Contains(a.away, j.To):
		case j.Status == JobAssigned:
			return
		case j.Status == JobDone:
			parts++
		}
	}
	if parts > 1 {
		a.Jobs = append(a.Jobs, Job{JobPlan: JobPlan{To: a.Lead, Title: "결과를 하나로 정리"}, Status: JobAssigned, Since: p.Seq, Combines: true})
	}
}

// handIn keeps what the screen shows of a report. The state holds no long text.
func (j *Job) handIn(p Post, files []string) {
	j.Gist, j.Report, j.Evidence, j.Files = p.Gist, p.Seq, p.Evidence, files
	j.Text, j.More = "", p.Body != ""
	if j.More && utf8.RuneCountInString(p.Body) <= answerMaxRunes {
		j.Text, j.More = p.Body, false
	}
}
