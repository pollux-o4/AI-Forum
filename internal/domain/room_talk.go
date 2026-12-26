package domain

import (
	"slices"
	"strconv"
	"strings"
)

// What AIs say to each other in a discussion, and going on without one that does not answer (FORUM-008).

// voice records an opinion or a rebuttal; the last one closes the stage.
func (s *RoomState) voice(p Post) error {
	a, err := s.openAsk(p)
	if err != nil {
		return err
	}
	late := p.Kind == PostOpinion && slices.Contains(a.Later, p.From)
	if !late && (string(a.Stage) != string(p.Kind) || !a.owes(p.From)) {
		return ErrDutyOver
	}
	if strings.TrimSpace(p.Gist) == "" && !p.Pass {
		return RoomError("한 줄 요약(gist)을 입력해 주세요")
	}
	if p.On != 0 && !p.Pass {
		disputed := slices.IndexFunc(a.Opinions, func(v Voice) bool { return v.Seq == p.On && v.AI != p.From && !v.Pass })
		if a.Stage != AskRebut || disputed < 0 {
			return RoomError("on에는 반론할 다른 AI 의견의 post 번호를 입력해 주세요")
		}
		a.Points = a.Points.Raise(Point{
			ID: pointID(p.Seq), Title: p.Gist, RaisedBy: p.From, Against: a.Opinions[disputed].AI, Status: PointContested, Seq: p.Seq,
		})
	}
	voice := Voice{AI: p.From, Seq: p.Seq, Gist: p.Gist, Pass: p.Pass, More: p.Body != "", On: p.On}
	for _, e := range p.Evidence[:min(len(p.Evidence), maxVoiceEvidence)] {
		voice.Evidence = append(voice.Evidence, clip(e, GistMaxRunes))
	}
	if late {
		a.joinLate(voice, p)
		return nil
	}
	voices := a.voices()
	*voices = append(*voices, voice)
	a.advance(p)
	return nil
}

// maxVoiceEvidence is how much evidence travels with an opinion; the full post has the rest. More is not
// refused: rooms already have such posts, and a room whose log is refused cannot be opened.
const maxVoiceEvidence = 2

func pointID(seq int64) string { return strconv.FormatInt(seq, 10) }

// reply answers the other side of one dispute. To pass is to give way.
func (s *RoomState) reply(p Post) error {
	a, err := s.openAsk(p)
	if err != nil {
		return err
	}
	owed := func(point Point) bool { return point.ID == pointID(p.On) }
	if a.Stage != AskReply || !slices.ContainsFunc(a.Points.OwedBy(p.From), owed) {
		return ErrDutyOver
	}
	act := ActClaim
	if p.Pass {
		act = ActConcession
	} else if strings.TrimSpace(p.Gist) == "" {
		return RoomError("한 줄 답(gist)을 입력해 주세요. 상대가 맞으면 pass를 true로 보내세요")
	}
	a.Points = a.Points.Apply(Move{Seq: p.Seq, Point: pointID(p.On), By: p.From, Act: act, Text: p.Gist, Evidence: p.Evidence[:min(len(p.Evidence), maxVoiceEvidence)]})
	a.StageAt = p.At
	a.advance(p)
	return nil
}

func (s *RoomState) brief(p Post) error {
	a, err := s.openAsk(p)
	if err != nil {
		return err
	}
	if a.Stage != AskBrief || a.Organizer != p.From {
		return ErrDutyOver
	}
	if p.Brief == nil {
		return RoomError("대안 비교표(criteria, options)를 입력해 주세요")
	}
	decision, err := Decide(a.Text, p.Brief.DecisionDraft)
	if err != nil {
		return RoomError("비교표를 고쳐 주세요: " + err.Error())
	}
	plans := make(map[string][]JobPlan, len(decision.Options))
	for _, o := range decision.Options {
		jobs := p.Brief.Jobs[o.ID]
		if len(jobs) > MaxOptionJobs {
			return RoomError("대안 하나에 할 일은 4개까지 등록할 수 있어요")
		}
		for _, j := range jobs {
			if err := s.checkPlan(j); err != nil {
				return err
			}
		}
		plans[o.ID] = jobs
	}
	a.Decision, a.Plans, a.briefed = &decision, plans, p.Seq
	a.enter(AskChoose, p)
	return nil
}

// skip goes on without one AI, or without everyone who has not answered the current stage.
func (s *RoomState) skip(p Post) error {
	a, err := s.openAsk(p)
	if err != nil {
		return err
	}
	if !a.CanSkip() {
		return RoomError("아직 접수된 의견이 없어 진행할 수 없어요")
	}
	leaving := a.Missing()
	if p.To != "" {
		if !slices.Contains(leaving, p.To) {
			return ErrDutyOver
		}
		leaving = []string{p.To}
	}
	if len(leaving) == len(a.Crew) { // every opinion is in, so any of them can write the brief
		a.enter(AskBrief, p)
		a.advance(p)
		return nil
	}
	a.goOnWithout(p, leaving...)
	return nil
}
