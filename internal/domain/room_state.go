package domain

import (
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

// RoomState is the log applied from the beginning. Only Apply changes it.
type RoomState struct {
	Seq  int64
	At   time.Time // timestamp of the last applied post
	AIs  []RoomAI
	Asks []*Ask
	// Names keeps every AI that ever joined, so the history stays readable after one leaves.
	Names map[string]string

	open []*Ask // not closed; at most MaxOpenAsks, so finding duties never scans the history
}

// Open returns the asks still in progress, oldest first.
func (s *RoomState) Open() []*Ask { return s.open }

// AI returns the AI with this id.
func (s *RoomState) AI(id string) (RoomAI, bool) {
	i := slices.IndexFunc(s.AIs, func(a RoomAI) bool { return a.ID == id })
	if i < 0 {
		return RoomAI{}, false
	}
	return s.AIs[i], true
}

// FindAsk returns the ask with this number, or nil. Asks are in order, so this is a binary search.
func (s *RoomState) FindAsk(seq int64) *Ask {
	i, ok := slices.BinarySearchFunc(s.Asks, seq, func(a *Ask, seq int64) int { return int(a.Seq - seq) })
	if !ok {
		return nil
	}
	return s.Asks[i]
}

// Apply is the only rule for what may happen in a room. A refused post leaves the state unchanged.
func (s *RoomState) Apply(p Post) error {
	if p.Seq != s.Seq+1 {
		return ErrPostConflict
	}
	apply, ok := roomRules[p.Kind]
	if !ok {
		return RoomError("지원하지 않는 기록이에요: " + string(p.Kind))
	}
	if utf8.RuneCountInString(p.Gist) > GistMaxRunes || utf8.RuneCountInString(p.Body) > PostBodyMaxRunes {
		return RoomError("내용이 너무 길어요. 한 줄 요약은 120자, 본문은 4000자까지 입력할 수 있어요")
	}
	if err := apply(s, p); err != nil {
		return err
	}
	s.Seq, s.At = p.Seq, p.At
	for _, a := range s.open {
		if a.Seq == p.Seq || a.Seq == p.Ask || p.Kind == PostLeave { // leaving touches every ask it was in
			a.Moved = p.Seq
		}
	}
	s.open = slices.DeleteFunc(s.open, func(a *Ask) bool { return a.Stage == AskClosed })
	return nil
}

var roomRules = map[PostKind]func(*RoomState, Post) error{
	PostJoin:    (*RoomState).join,
	PostLeave:   (*RoomState).leave,
	PostAsk:     (*RoomState).ask,
	PostAdd:     (*RoomState).add,
	PostOpinion: (*RoomState).voice,
	PostRebut:   (*RoomState).voice,
	PostReply:   (*RoomState).reply,
	PostBrief:   (*RoomState).brief,
	PostChoose:  (*RoomState).choose,
	PostReport:  (*RoomState).report,
	PostConfirm: (*RoomState).confirm,
	PostRedo:    (*RoomState).giveBack,
	PostHandOff: (*RoomState).giveBack,
	PostSkip:    (*RoomState).skip,
	PostStop:    (*RoomState).stop,
	PostFail:    (*RoomState).fail,
	PostRetry:   (*RoomState).retry,
	PostTake:    (*RoomState).take,
}

func (s *RoomState) join(p Post) error {
	if p.AI == nil || p.AI.ID == "" || strings.TrimSpace(p.AI.Name) == "" {
		return RoomError("AI의 이름을 입력해 주세요")
	}
	if len(s.AIs) >= MaxRoomAIs {
		return RoomError("한 방에 AI를 6개까지 초대할 수 있어요")
	}
	for _, a := range s.AIs {
		if a.ID == p.AI.ID || a.Name == p.AI.Name {
			return RoomError("같은 이름의 AI가 이미 있어요")
		}
	}
	s.AIs = append(s.AIs, *p.AI)
	if s.Names == nil {
		s.Names = make(map[string]string)
	}
	s.Names[p.AI.ID] = p.AI.Name
	return nil
}

func (s *RoomState) leave(p Post) error {
	if _, ok := s.AI(p.To); !ok {
		return RoomError("방에 없는 AI예요")
	}
	s.AIs = slices.DeleteFunc(slices.Clone(s.AIs), func(a RoomAI) bool { return a.ID == p.To })
	for _, a := range s.open {
		for i := range a.Jobs {
			if j := &a.Jobs[i]; j.To == p.To && j.Status == JobAssigned {
				j.Status, j.Gist = JobBlocked, "담당 AI가 방에서 제외됐어요"
			}
		}
		a.Later, a.away = without(a.Later, p.To), without(a.away, p.To)
		if slices.Contains(a.leads, p.To) && a.Stage == AskLead {
			a.dropLead(s.AIs, p)
		}
		if a.Stage == AskWork {
			s.combine(a, p)
		}
		if slices.Contains(a.Crew, p.To) {
			a.dismiss(p, p.To)
		}
	}
	return nil
}

func (s *RoomState) ask(p Post) error {
	text := strings.TrimSpace(p.Body)
	switch {
	case text == "":
		return RoomError("요청 내용을 입력해 주세요")
	case utf8.RuneCountInString(text) > AskMaxRunes:
		return RoomError("요청은 1000자까지 입력할 수 있어요")
	case p.Seq > MaxRoomPosts:
		return RoomError("방의 기록 한도에 도달했어요. 새 방에서 계속해 주세요")
	case len(s.AIs) == 0:
		return RoomError("먼저 AI를 초대해 주세요")
	case len(s.open) >= MaxOpenAsks:
		return RoomError("진행 중인 업무가 5개예요. 하나를 완료하거나 중단해 주세요")
	}
	a := &Ask{Seq: p.Seq, At: p.At, Text: text}
	to := p.To
	if to == "" && len(s.AIs) == 1 && len(p.Leads) == 0 {
		to = s.AIs[0].ID
	}
	if to != "" {
		if _, ok := s.AI(to); !ok {
			return RoomError("방에 없는 AI예요")
		}
	}
	switch {
	case len(p.Leads) > 0:
		for _, id := range p.Leads {
			if _, ok := s.AI(id); !ok {
				return RoomError("방에 없는 AI예요")
			}
		}
		a.leads, a.Lead, a.away, a.Named = p.Leads, p.Leads[0], p.Later, to
		a.enter(AskLead, p)
	case to != "":
		a.Jobs = []Job{{JobPlan: JobPlan{To: to, Title: text}, Status: JobAssigned, Since: p.Seq}}
		a.enter(AskWork, p)
	default:
		a.Later = p.Later
		a.gather(s.AIs)
		a.enter(AskOpinion, p)
	}
	s.Asks, s.open = append(s.Asks, a), append(s.open, a)
	return nil
}

// add lets the user steer. Only work that is still unfinished is rung again.
func (s *RoomState) add(p Post) error {
	a, err := s.openAsk(p)
	if err != nil {
		return err
	}
	text := strings.TrimSpace(p.Body)
	if text == "" || utf8.RuneCountInString(text) > AskMaxRunes {
		return RoomError("추가 내용을 1000자 이내로 입력해 주세요")
	}
	a.Notes = append(a.Notes, text)
	if len(a.Notes) > MaxNotes {
		a.Notes = slices.Clone(a.Notes[1:])
	}
	a.Since, a.noted = p.Seq, p.Seq
	for i := range a.Jobs {
		if a.Jobs[i].Status == JobAssigned {
			a.Jobs[i].Since = p.Seq
		}
	}
	return nil
}

func (s *RoomState) checkPlan(j JobPlan) error {
	if _, ok := s.AI(j.To); !ok {
		return RoomError("할 일의 to에는 방에 있는 AI의 id를 입력해 주세요: " + j.To)
	}
	for _, text := range []string{j.Title, j.DoneWhen} {
		if strings.TrimSpace(text) == "" || utf8.RuneCountInString(text) > GistMaxRunes {
			return RoomError("할 일마다 title과 done_when을 120자 이내로 입력해 주세요")
		}
	}
	return nil
}

func (s *RoomState) choose(p Post) error {
	a, err := s.openAsk(p)
	if err != nil {
		return err
	}
	if a.Stage != AskChoose {
		return ErrDutyOver
	}
	jobs, ok := a.Plans[p.Option]
	if !ok {
		return RoomError("존재하지 않는 대안이에요")
	}
	a.Chosen, a.Plans, a.picked = p.Option, nil, p.Seq
	for _, plan := range jobs {
		job := Job{JobPlan: plan, Status: JobAssigned, Since: p.Seq}
		if _, here := s.AI(plan.To); !here {
			job.Status, job.Gist = JobBlocked, "담당 AI가 방에서 제외됐어요"
		}
		a.Jobs = append(a.Jobs, job)
	}
	a.enter(AskWork, p)
	a.closeIfDone(p)
	return nil
}

func (s *RoomState) stop(p Post) error {
	a, err := s.openAsk(p)
	if err != nil {
		return err
	}
	a.Stopped = true
	a.enter(AskClosed, p)
	return nil
}

func (s *RoomState) openAsk(p Post) (*Ask, error) {
	a := s.FindAsk(p.Ask)
	if a == nil {
		return nil, ErrNotFound
	}
	if a.Stage == AskClosed {
		return nil, ErrDutyOver
	}
	return a, nil
}
