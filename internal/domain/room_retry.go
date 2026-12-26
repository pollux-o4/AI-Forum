package domain

import "slices"

// What happens when an AI the server woke gives no answer (FORUM-014). Nothing that was said is lost.

// fail records why. The others go on without the AI; when nobody is left the ask waits for the user.
func (s *RoomState) fail(p Post) error {
	if p.Job > 0 {
		a, j, err := s.jobOf(p)
		if err != nil {
			return err
		}
		if j.To != p.From || j.Status != JobAssigned {
			return ErrDutyOver
		}
		j.Status, j.Failed, j.Gist = JobBlocked, true, p.Gist
		s.combine(a, p)
		return nil
	}
	a, err := s.openAsk(p)
	if err != nil {
		return err
	}
	if slices.Contains(a.Later, p.From) { // nobody waits for it, so nobody has to know
		a.Later = without(a.Later, p.From)
		return nil
	}
	if !a.owes(p.From) {
		return ErrDutyOver
	}
	if a.Stage == AskLead && a.nextLead(p) { // the user only sees that somebody else answers
		return nil
	}
	a.Troubles = append(slices.Clone(a.Troubles), Voice{AI: p.From, Seq: p.Seq, Gist: p.Gist})
	if len(a.Crew) == 1 || a.Stage == AskLead {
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
		a.Stuck, a.Troubles = false, nil
		if a.Stage == AskLead {
			a.Lead = a.leads[0]
		} else {
			a.gather(s.AIs)
		}
		a.Since, a.StageAt = p.Seq, p.At
		a.advance(p)
		return nil
	}
	if a.Stage == AskChoose && slices.ContainsFunc(a.Opinions, lateView) {
		if len(a.Crew) == 0 { // those who wrote the brief left the room
			a.gather(s.AIs)
		}
		if len(a.Crew) == 0 {
			return ErrDutyOver
		}
		a.reconsider(p)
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
