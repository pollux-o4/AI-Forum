package domain

import (
	"errors"
	"slices"
	"strings"
)

// QuestionKind categorizes audience questions that drive compounding depth (FORUM-002).
type QuestionKind string

const (
	QuestionCounterOpinion QuestionKind = "counter_opinion"
	QuestionDeeper         QuestionKind = "deeper_question"
	QuestionFollowUp       QuestionKind = "follow_up"
)

// ContributionKind classifies audience context layered onto a Q&A board item (FORUM-002).
type ContributionKind string

const (
	ContributionExperience       ContributionKind = "experience"
	ContributionAlternative      ContributionKind = "alternative"
	ContributionSocialConvention ContributionKind = "social_convention"
	ContributionBelief           ContributionKind = "belief"
	ContributionHeuristic        ContributionKind = "heuristic"
)

// AudienceContribution is an experience, alternative, convention, belief, or heuristic attached to a board item.
type AudienceContribution struct {
	ID       string           `json:"id"`
	AuthorID string           `json:"author_id"`
	Kind     ContributionKind `json:"kind"`
	Body     string           `json:"body"`
}

// HigherOrderAnswer synthesizes audience contributions (experience, conventions, heuristics, alternatives)
// into an elevated expert response on a filtered core issue (FORUM-002).
type HigherOrderAnswer struct {
	SpeakerID               string   `json:"speaker_id"`
	ConventionAudit         string   `json:"convention_audit,omitempty"`
	TradeoffAnalysis        string   `json:"tradeoff_analysis,omitempty"`
	ElevatedSynthesis       string   `json:"elevated_synthesis"`
	ReferencedContributions []string `json:"referenced_contributions,omitempty"`
}

// QaBoardItem represents a prioritized audience question card on the Q&A board (FORUM-002).
type QaBoardItem struct {
	ID            string                 `json:"id"`
	IssueID       string                 `json:"issue_id,omitempty"`
	Kind          QuestionKind           `json:"kind"`
	Prompt        string                 `json:"prompt"`
	Contributions []AudienceContribution `json:"contributions,omitempty"`
	Upvotes       int                    `json:"upvotes"`
	Answer        *HigherOrderAnswer     `json:"answer,omitempty"`
}

// AddContribution validates and attaches an audience experience, alternative, convention, belief, or heuristic.
func (item *QaBoardItem) AddContribution(c AudienceContribution) error {
	if strings.TrimSpace(c.ID) == "" || strings.TrimSpace(c.Body) == "" {
		return errors.New("audience contribution requires id and body")
	}
	switch c.Kind {
	case ContributionExperience,
		ContributionAlternative,
		ContributionSocialConvention,
		ContributionBelief,
		ContributionHeuristic:
	default:
		return errors.New("unsupported audience contribution kind: " + string(c.Kind))
	}
	item.Contributions = append(item.Contributions, c)
	return nil
}

// ApplyUpvote increments or decrements upvotes while rejecting negative totals (DATA-001).
func (item *QaBoardItem) ApplyUpvote(delta int) error {
	if item.Upvotes+delta < 0 {
		return errors.New("upvote count cannot be negative")
	}
	item.Upvotes += delta
	return nil
}

// AttachHigherOrderAnswer records a speaker's higher-order synthesis for this filtered board item.
func (item *QaBoardItem) AttachHigherOrderAnswer(ans HigherOrderAnswer) error {
	if strings.TrimSpace(ans.SpeakerID) == "" || strings.TrimSpace(ans.ElevatedSynthesis) == "" {
		return errors.New("higher-order answer requires speaker_id and elevated_synthesis")
	}
	item.Answer = &ans
	return nil
}

// PrioritizeQaBoard returns a sorted copy ordered by upvotes desc, then contribution richness desc, then ID asc.
func PrioritizeQaBoard(items []QaBoardItem) []QaBoardItem {
	ranked := slices.Clone(items)
	slices.SortFunc(ranked, func(a, b QaBoardItem) int {
		if a.Upvotes != b.Upvotes {
			return b.Upvotes - a.Upvotes
		}
		if len(a.Contributions) != len(b.Contributions) {
			return len(b.Contributions) - len(a.Contributions)
		}
		return strings.Compare(a.ID, b.ID)
	})
	return ranked
}
