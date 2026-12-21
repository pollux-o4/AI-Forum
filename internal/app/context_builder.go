package app

import (
	"ai-forum/internal/domain"
	"strings"
)

// ContextBudget bounds the structured context passed to an AgentDriver (COST-001).
type ContextBudget struct {
	MaxRecentTurns   int
	MaxBodyChars     int
	TokenBudget      int
	MaxTurnsPerAgent int
}

// DefaultContextBudget returns the canonical token-minimizing context budget (COST-001).
func DefaultContextBudget() ContextBudget {
	return ContextBudget{
		MaxRecentTurns:   4,
		MaxBodyChars:     1200,
		TokenBudget:      12000,
		MaxTurnsPerAgent: 6,
	}
}

// SummaryWrapUpMode reports whether the session has reached 85% of the token budget
// and should transition into wrap-up/synthesis mode (COST-001).
func SummaryWrapUpMode(totalTokens int) bool {
	return SummaryWrapUpModeWithBudget(totalTokens, DefaultContextBudget())
}

// SummaryWrapUpModeWithBudget reports whether totalTokens meets or exceeds 85% of budget.TokenBudget.
func SummaryWrapUpModeWithBudget(totalTokens int, budget ContextBudget) bool {
	tb := budget.TokenBudget
	if tb <= 0 {
		tb = DefaultContextBudget().TokenBudget
	}
	return totalTokens >= int(float64(tb)*0.85)
}

// BuildTurnContext constructs the minimal structured TurnContext for a speaker (COST-001).
// During ExecBlindParallel (presentation), RecentTurns is strictly nil to prevent conformity bias.
// During panel/qa, it supplies Frame, extracted Issues from summaries, bounded RecentTurns,
// and the expert's ReusableTurnState.
func BuildTurnContext(
	session domain.ForumSession,
	phase domain.PhaseSpec,
	speaker domain.Participant,
	state *domain.ReusableTurnState,
	frame *domain.DiscussionFrame,
	summaries []domain.IssueSummary,
	history []domain.StageEvent,
	intervention *domain.Intervention,
) domain.TurnContext {
	return BuildTurnContextWithBudget(
		DefaultContextBudget(),
		session,
		phase,
		speaker,
		state,
		frame,
		summaries,
		history,
		intervention,
	)
}

// BuildTurnContextWithBudget constructs a TurnContext using an explicit ContextBudget.
func BuildTurnContextWithBudget(
	budget ContextBudget,
	session domain.ForumSession,
	phase domain.PhaseSpec,
	speaker domain.Participant,
	state *domain.ReusableTurnState,
	frame *domain.DiscussionFrame,
	summaries []domain.IssueSummary,
	history []domain.StageEvent,
	intervention *domain.Intervention,
) domain.TurnContext {
	if budget.MaxRecentTurns <= 0 {
		budget.MaxRecentTurns = DefaultContextBudget().MaxRecentTurns
	}
	if budget.MaxBodyChars <= 0 {
		budget.MaxBodyChars = DefaultContextBudget().MaxBodyChars
	}

	ctx := domain.TurnContext{
		SessionID:    session.ID,
		Topic:        session.Topic,
		Phase:        phase,
		Speaker:      speaker,
		TurnState:    cloneTurnState(state),
		Frame:        frame,
		Intervention: intervention,
	}

	if len(summaries) > 0 {
		issues := make([]domain.Issue, 0)
		seen := make(map[string]struct{})
		for _, s := range summaries {
			for _, iss := range s.Issues {
				if iss.ID != "" {
					if _, dup := seen[iss.ID]; dup {
						continue
					}
					seen[iss.ID] = struct{}{}
				}
				issues = append(issues, iss)
			}
		}
		if len(issues) > 0 {
			ctx.KnownIssues = issues
		}
	}

	// Blind parallel presentations MUST NOT receive other speakers' recent turns.
	if phase.ExecutionMode == domain.ExecBlindParallel || phase.Stage == domain.StagePresentation {
		ctx.RecentTurns = nil
		return ctx
	}

	if len(history) > 0 {
		start := len(history) - budget.MaxRecentTurns
		if start < 0 {
			start = 0
		}
		recent := make([]domain.SpeechTurn, 0, len(history)-start)
		for _, ev := range history[start:] {
			recent = append(recent, domain.SpeechTurn{
				SpeakerID:    ev.SpeakerID,
				Act:          ev.SpeechAct,
				Summary:      ev.Summary,
				Body:         truncateChars(ev.Body, budget.MaxBodyChars),
				InnerThought: truncateChars(ev.InnerThought, budget.MaxBodyChars/2),
				TargetID:     ev.TargetID,
				TokenCount:   ev.TokenCount,
			})
		}
		ctx.RecentTurns = recent
	}

	return ctx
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

func cloneTurnState(state *domain.ReusableTurnState) *domain.ReusableTurnState {
	if state == nil {
		return nil
	}
	cp := *state
	if len(state.ActiveClaims) > 0 {
		cp.ActiveClaims = append([]string(nil), state.ActiveClaims...)
	}
	return &cp
}
