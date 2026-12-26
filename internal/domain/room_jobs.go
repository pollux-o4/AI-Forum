package domain

import (
	"slices"
	"strings"
	"unicode/utf8"
)

// Work in the hands of one AI: handing it in, accepting it and giving it back (FORUM-008, FORUM-014).

func (s *RoomState) report(p Post) error {
	a, j, err := s.jobOf(p)
	if err != nil {
		return err
	}
	if j.To != p.From || j.Status != JobAssigned {
		return ErrDutyOver
	}
	switch {
	case strings.TrimSpace(p.Gist) == "":
		return RoomError("결과를 한 줄(gist)로 입력해 주세요")
	case len(p.Evidence) > MaxEvidence:
		return RoomError("근거는 5개까지 입력할 수 있어요")
	case !p.Blocked && j.DoneWhen != "" && len(p.Evidence)+len(p.Files) == 0:
		return RoomError("완료 근거(evidence)를 입력해 주세요. 완료하지 못했으면 blocked를 true로 보내세요")
	}
	names, err := fileNames(p.Files)
	if err != nil {
		return err
	}
	j.Gist, j.Report, j.Evidence, j.Files, j.More = p.Gist, p.Seq, p.Evidence, names, p.Body != ""
	switch {
	case p.Blocked:
		j.Status = JobBlocked
	case j.DoneWhen == "": // asked directly: the answer itself is the result
		j.Status = JobDone
	default:
		j.Status = JobReported
	}
	a.closeIfDone(p)
	return nil
}

// fileNames checks what was handed in and returns only the names: the state never holds the texts.
func fileNames(files []File) ([]string, error) {
	if len(files) > MaxFiles {
		return nil, RoomError("결과 파일은 5개까지 제출할 수 있어요")
	}
	var names []string
	size := 0
	for _, f := range files {
		n := utf8.RuneCountInString(f.Name)
		if n == 0 || n > FileNameMaxRunes || strings.ContainsAny(f.Name, "/\\\x00\n\r") || slices.Contains(names, f.Name) {
			return nil, RoomError("결과 파일마다 서로 다른 이름을 80자 이내로 입력해 주세요. 폴더는 쓸 수 없어요")
		}
		size += len(f.Content)
		names = append(names, f.Name)
	}
	if size > FilesMaxBytes {
		return nil, RoomError("결과 파일은 모두 합쳐 200KB까지 제출할 수 있어요")
	}
	return names, nil
}

// confirm accepts one report, or every waiting report when no job is named.
func (s *RoomState) confirm(p Post) error {
	a, err := s.openAsk(p)
	if err != nil {
		return err
	}
	confirmed := false
	for i := range a.Jobs {
		if j := &a.Jobs[i]; (p.Job == 0 || p.Job == i+1) && j.Status == JobReported {
			j.Status, confirmed = JobDone, true
		}
	}
	if !confirmed {
		return RoomError("확인할 보고가 없어요")
	}
	a.closeIfDone(p)
	return nil
}

// giveBack puts a job in an AI's hands again: the same one with a remark, or another one.
func (s *RoomState) giveBack(p Post) error {
	a, j, err := s.jobOf(p)
	if err != nil {
		return err
	}
	if a.Stage == AskClosed && len(s.open) >= MaxOpenAsks {
		return RoomError("진행 중인 업무가 5개예요. 하나를 완료하거나 중단해 주세요")
	}
	to := j.To
	if p.Kind == PostHandOff {
		to = p.To
		if to == j.To {
			return RoomError("이미 담당 중인 AI예요")
		}
	} else if j.Status == JobAssigned {
		return RoomError("아직 진행 중인 업무예요")
	}
	if _, ok := s.AI(to); !ok {
		return RoomError("방에 없는 AI예요. 담당 AI를 변경해 주세요")
	}
	if utf8.RuneCountInString(p.Body) > AskMaxRunes {
		return RoomError("요청은 1000자까지 입력할 수 있어요")
	}
	j.Redo = strings.TrimSpace(p.Body)
	j.assign(to, p)
	if a.Stage == AskClosed {
		a.enter(AskWork, p)
		s.open = append(s.open, a)
		slices.SortFunc(s.open, func(x, y *Ask) int { return int(x.Seq - y.Seq) })
	}
	return nil
}

func (s *RoomState) jobOf(p Post) (*Ask, *Job, error) {
	a := s.FindAsk(p.Ask)
	if a == nil || p.Job < 1 || p.Job > len(a.Jobs) {
		return nil, nil, ErrNotFound
	}
	if a.Stopped {
		return nil, nil, ErrDutyOver
	}
	return a, &a.Jobs[p.Job-1], nil
}

// assign puts the job in an AI's hands.
func (j *Job) assign(to string, p Post) {
	j.To, j.Status, j.Failed, j.Since = to, JobAssigned, false, p.Seq
	j.Round++
}
