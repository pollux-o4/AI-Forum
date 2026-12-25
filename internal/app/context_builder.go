package app

import (
	"strings"

	"ai-forum/internal/domain"
)

// ContextBudget bounds the structured context passed to an AgentDriver (COST-001).
type ContextBudget struct {
	MaxRecentTurns int
	MaxBodyChars   int
	MaxPoints      int
}

// DefaultContextBudget returns the canonical token-minimizing context budget (COST-001).
func DefaultContextBudget() ContextBudget {
	return ContextBudget{MaxRecentTurns: 4, MaxBodyChars: 1200, MaxPoints: 12}
}

// BuildTurnContext gives a speaker what it needs and no more: its own words, the board, the point to
// take up and the latest speeches. A blind presentation sees nothing the others brought up in this
// forum, only what the previous forum left (COST-001, FORUM-003).
func BuildTurnContext(budget ContextBudget, snap domain.SessionSnapshot, phase domain.PhaseSpec, speaker domain.Participant, iv *domain.Intervention) domain.TurnContext {
	req := domain.TurnContext{
		SessionID:    snap.Session.ID,
		Engine:       snap.Session.Engine,
		Topic:        snap.Session.Topic,
		Phase:        phase,
		Speaker:      speaker,
		Own:          domain.WordsOf(snap.StageEvents, speaker.ID),
		Frame:        withoutPoints(snap.Frame),
		Intervention: iv,
	}
	if phase.ExecutionMode == domain.ExecBlindParallel || phase.Stage == domain.StagePresentation {
		req.Board = domain.ForumBoard(snap.Frame, nil).Digest(budget.MaxPoints)
		return req
	}
	req.Board = snap.Points.Digest(budget.MaxPoints)
	if phase.Stage == domain.StagePanel {
		req.Focus = snap.Points.FocusFor(speaker.ID)
	}
	for _, ev := range snap.StageEvents[max(0, len(snap.StageEvents)-budget.MaxRecentTurns):] {
		req.RecentTurns = append(req.RecentTurns, domain.SpeechTurn{
			SpeakerID: ev.SpeakerID,
			Act:       ev.SpeechAct,
			Summary:   ev.Summary,
			Body:      truncateChars(ev.Body, budget.MaxBodyChars),
			TargetID:  ev.TargetID,
			IssueID:   ev.IssueID,
		})
	}
	return req
}

// withoutPoints leaves out the inherited points, which are already on the board.
func withoutPoints(frame *domain.DiscussionFrame) *domain.DiscussionFrame {
	if frame == nil || frame.Carried == nil {
		return frame
	}
	f, last := *frame, *frame.Carried
	last.Points = nil
	f.Carried = &last
	return &f
}

func truncateChars(s string, maxChars int) string {
	if maxChars <= 0 {
		return ""
	}
	r := []rune(strings.TrimSpace(s))
	if len(r) <= maxChars {
		return string(r)
	}
	return string(r[:maxChars]) + "…"
}
