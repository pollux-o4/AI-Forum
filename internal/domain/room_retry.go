package domain

import "slices"

// What happens when an AI the server woke gives no answer (FORUM-014). Nothing that was said is lost.

// fail records why. The others go on without the AI; when nobody is left the ask waits for the user.
func (s *RoomState) fail(p Post) error {
	if p.Job > 0 {
		_, j, err := s.jobOf(p)
		if err != nil {
			return err
		}
		if j.To != p.From || j.Status != JobAssigned {
			return ErrDutyOver
		}
		j.Status, j.Failed, j.Gist = JobBlocked, true, p.Gist
		return nil
	}
	a, err := s.openAsk(p)
	if err != nil {
		return err
	}
	if !a.owes(p.From) {
		return ErrDutyOver
	}
	a.Troubles = append(slices.Clone(a.Troubles), Voice{AI: p.From, Seq: p.Seq, Gist: p.Gist})
	if len(a.Crew) == 1 {
		a.Stuck = true
		return nil
	}
	a.dismiss(p, p.From)
	return nil
}

// retry goes on from where the answers stopped, with every AI that is in the room by now.
func (s *RoomState) retry(p Post) error {
	a, err := s.openAsk(p)
	if err != nil {
		return err
	}
	if a.Stuck {
		a.Stuck, a.Troubles, a.Crew = false, nil, nil
		for _, ai := range s.AIs {
			a.Crew = append(a.Crew, ai.ID)
		}
		a.Since, a.StageAt = p.Seq, p.At
		a.advance(p)
		return nil
	}
	again := false
	for i := range a.Jobs {
		j := &a.Jobs[i]
		if _, here := s.AI(j.To); here && j.Failed && (p.Job == 0 || p.Job == i+1) {
			j.assign(j.To, p)
			again = true
		}
	}
	if !again {
		return ErrDutyOver
	}
	return nil
}
