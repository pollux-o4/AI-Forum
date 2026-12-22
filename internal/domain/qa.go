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

// QaItemStatus tracks the lifecycle of a Q&A board item (DATA-001).
type QaItemStatus string

const (
	QaStatusOpen     QaItemStatus = "open"
	QaStatusAnswered QaItemStatus = "answered"
	QaStatusMerged   QaItemStatus = "merged"
	QaStatusDeferred QaItemStatus = "deferred"
)

// Validate checks that s is a supported QaItemStatus.
func (s QaItemStatus) Validate() error {
	switch s {
	case QaStatusOpen, QaStatusAnswered, QaStatusMerged, QaStatusDeferred:
		return nil
	default:
		return errors.New("unsupported qa item status: " + string(s))
	}
}

// AudienceContribution is an experience, alternative, convention, belief, or heuristic attached to a board item.
type AudienceContribution struct {
	ID        string           `json:"id"`
	AuthorID  string           `json:"author_id"`
	Kind      ContributionKind `json:"kind"`
	Body      string           `json:"body"`
	CreatedAt string           `json:"created_at,omitempty"`
}

// HigherOrderAnswer synthesizes audience contributions (experience, conventions, heuristics, alternatives)
// into an elevated expert response on a filtered core issue (FORUM-002).
type HigherOrderAnswer struct {
	SpeakerID               string   `json:"speaker_id"`
	ConventionAudit         string   `json:"convention_audit,omitempty"`
	TradeoffAnalysis        string   `json:"tradeoff_analysis,omitempty"`
	ElevatedSynthesis       string   `json:"elevated_synthesis"`
	ReferencedContributions []string `json:"referenced_contributions,omitempty"`
	AnsweredAt              string   `json:"answered_at,omitempty"`
}

// QaBoardItem represents a prioritized audience question card on the Q&A board (FORUM-002).
type QaBoardItem struct {
	ID            string                 `json:"id"`
	SessionID     string                 `json:"session_id,omitempty"`
	SchemaVersion string                 `json:"schema_version,omitempty"`
	IssueID       string                 `json:"issue_id,omitempty"`
	Kind          QuestionKind           `json:"kind"`
	Prompt        string                 `json:"prompt"`
	Contributions []AudienceContribution `json:"contributions,omitempty"`
	Upvotes       int                    `json:"upvotes"`
	PriorityScore float64                `json:"priority_score,omitempty"`
	MergedFrom    []string               `json:"merged_from,omitempty"`
	Status        QaItemStatus           `json:"status,omitempty"`
	Answer        *HigherOrderAnswer     `json:"answer,omitempty"`
	CreatedAt     string                 `json:"created_at,omitempty"`
	UpdatedAt     string                 `json:"updated_at,omitempty"`
}

func validateContribution(c AudienceContribution) error {
	if strings.TrimSpace(c.ID) == "" || strings.TrimSpace(c.Body) == "" {
		return errors.New("audience contribution requires id and body")
	}
	switch c.Kind {
	case ContributionExperience,
		ContributionAlternative,
		ContributionSocialConvention,
		ContributionBelief,
		ContributionHeuristic:
		return nil
	default:
		return errors.New("unsupported audience contribution kind: " + string(c.Kind))
	}
}

// Validate checks DATA-001 invariants for a QaBoardItem.
func (item QaBoardItem) Validate() error {
	if strings.TrimSpace(item.ID) == "" || strings.TrimSpace(item.Prompt) == "" {
		return errors.New("qa item requires id and prompt")
	}
	switch item.Kind {
	case QuestionCounterOpinion, QuestionDeeper, QuestionFollowUp:
	default:
		return errors.New("unsupported question kind: " + string(item.Kind))
	}
	if item.Upvotes < 0 {
		return errors.New("upvote count cannot be negative")
	}
	if item.PriorityScore < 0 {
		return errors.New("priority_score cannot be negative")
	}
	if item.Status != "" {
		if err := item.Status.Validate(); err != nil {
			return err
		}
	}
	for _, c := range item.Contributions {
		if err := validateContribution(c); err != nil {
			return err
		}
	}
	return nil
}

// AddContribution validates and attaches an audience experience, alternative, convention, belief, or heuristic.
func (item *QaBoardItem) AddContribution(c AudienceContribution) error {
	if err := validateContribution(c); err != nil {
		return err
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

// RecalculatePriority updates PriorityScore from upvotes and contribution richness.
func (item *QaBoardItem) RecalculatePriority() {
	bonus := 0.0
	if item.Status == QaStatusAnswered {
		bonus = 0.0
	}
	item.PriorityScore = float64(item.Upvotes) + float64(len(item.Contributions))*0.5 + bonus
}

// MergeFrom folds a duplicate Q&A item into this representative item without losing contributions or upvotes (FORUM-002).
func (item *QaBoardItem) MergeFrom(other QaBoardItem) error {
	if strings.TrimSpace(other.ID) == "" {
		return errors.New("merged qa item requires id")
	}
	if other.ID == item.ID {
		return errors.New("cannot merge qa item into itself")
	}
	seen := make(map[string]struct{}, len(item.Contributions))
	for _, c := range item.Contributions {
		seen[c.ID] = struct{}{}
	}
	for _, c := range other.Contributions {
		if _, dup := seen[c.ID]; dup {
			continue
		}
		if err := validateContribution(c); err != nil {
			return err
		}
		item.Contributions = append(item.Contributions, c)
		seen[c.ID] = struct{}{}
	}
	if other.Upvotes < 0 {
		return errors.New("upvote count cannot be negative")
	}
	item.Upvotes += other.Upvotes
	if !slices.Contains(item.MergedFrom, other.ID) {
		item.MergedFrom = append(item.MergedFrom, other.ID)
	}
	for _, id := range other.MergedFrom {
		if id != item.ID && !slices.Contains(item.MergedFrom, id) {
			item.MergedFrom = append(item.MergedFrom, id)
		}
	}
	item.RecalculatePriority()
	return nil
}

// Absorb merges source into item and retires it. Contributions move rather than copy, so each one
// always belongs to exactly one question.
func (item *QaBoardItem) Absorb(source *QaBoardItem, now string) error {
	if err := item.MergeFrom(*source); err != nil {
		return err
	}
	item.UpdatedAt = now
	source.Contributions = nil
	source.Status = QaStatusMerged
	source.UpdatedAt = now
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
