package domain

import (
	"cmp"
	"errors"
	"fmt"
	"math"
	"slices"
	"strings"
	"time"
)

// Limits on a decision table. They bound both the reader's effort and the ranking cost.
const (
	MinOptions, MaxOptions   = 2, 6
	MinCriteria, MaxCriteria = 2, 6
	MinScore, MaxScore       = 1, 5
)

// Criterion is one thing the user gains or loses. Weights are relative; Decide turns them into shares.
type Criterion struct {
	ID     string  `json:"id"`
	Name   string  `json:"name"`
	Weight float64 `json:"weight"`
}

// OptionScore rates one option on one criterion from 1 (poor) to 5 (excellent).
type OptionScore struct {
	CriterionID string `json:"criterion_id"`
	Score       int    `json:"score"`
	Reason      string `json:"reason"`
}

// Option is one course of action. Total and DominatedBy are filled in by Decide.
type Option struct {
	ID          string        `json:"id"`
	Title       string        `json:"title"`
	Summary     string        `json:"summary"`
	Scores      []OptionScore `json:"scores"`
	Total       float64       `json:"total"`
	DominatedBy string        `json:"dominated_by,omitempty"`
}

// ExpertView is what one perspective argued before the options were compared.
type ExpertView struct {
	Lens    string `json:"lens"`
	Summary string `json:"summary"`
}

// Flip says how important a criterion must become for another option to win.
type Flip struct {
	CriterionID string  `json:"criterion_id"`
	OptionID    string  `json:"option_id"`
	FromShare   float64 `json:"from_share"`
	ToShare     float64 `json:"to_share"`
}

// DecisionDraft is the judgement supplied by experts: options, criteria and scores, but no winner.
type DecisionDraft struct {
	Criteria []Criterion  `json:"criteria"`
	Options  []Option     `json:"options"`
	Views    []ExpertView `json:"views,omitempty"`
	Caveats  []string     `json:"caveats,omitempty"`
}

// Decision is the trade-off analysis shared by every route (DATA-002).
// The winner is always computed here, never taken from a model.
type Decision struct {
	Topic         string      `json:"topic"`
	Criteria      []Criterion `json:"criteria"`
	Options       []Option    `json:"options"`
	RecommendedID string      `json:"recommended_id"`
	// TiedIDs는 추천안과 점수가 같은 다른 대안이다.
	TiedIDs []string     `json:"tied_ids,omitempty"`
	Flips   []Flip       `json:"flips"`
	Views   []ExpertView `json:"views,omitempty"`
	Caveats []string     `json:"caveats,omitempty"`
}

// Analysis is a saved quick analysis owned by one account (FORUM-004).
type Analysis struct {
	ID        string    `json:"id"`
	OwnerID   string    `json:"-"`
	Decision  Decision  `json:"decision"`
	CreatedAt time.Time `json:"created_at"`
}

// Validate checks that every option is scored exactly once on every criterion.
func (d DecisionDraft) Validate() error {
	if n := len(d.Criteria); n < MinCriteria || n > MaxCriteria {
		return fmt.Errorf("invalid decision: needs %d to %d criteria, got %d", MinCriteria, MaxCriteria, n)
	}
	if n := len(d.Options); n < MinOptions || n > MaxOptions {
		return fmt.Errorf("invalid decision: needs %d to %d options, got %d", MinOptions, MaxOptions, n)
	}
	criteria := make(map[string]bool, len(d.Criteria))
	for _, c := range d.Criteria {
		if strings.TrimSpace(c.ID) == "" || strings.TrimSpace(c.Name) == "" || criteria[c.ID] {
			return errors.New("invalid decision: criteria need unique ids and names")
		}
		if !(c.Weight > 0) || c.Weight > 1e6 {
			return errors.New("invalid decision: weight must be positive: " + c.ID)
		}
		criteria[c.ID] = true
	}
	options := make(map[string]bool, len(d.Options))
	for _, o := range d.Options {
		if strings.TrimSpace(o.ID) == "" || strings.TrimSpace(o.Title) == "" || options[o.ID] {
			return errors.New("invalid decision: options need unique ids and titles")
		}
		options[o.ID] = true
		scored := make(map[string]bool, len(o.Scores))
		for _, s := range o.Scores {
			if !criteria[s.CriterionID] || scored[s.CriterionID] {
				return fmt.Errorf("invalid decision: option %s has an unknown or repeated criterion %q", o.ID, s.CriterionID)
			}
			if s.Score < MinScore || s.Score > MaxScore {
				return fmt.Errorf("invalid decision: score must be %d to %d: %s", MinScore, MaxScore, o.ID)
			}
			scored[s.CriterionID] = true
		}
		if len(scored) != len(criteria) {
			return fmt.Errorf("invalid decision: option %s must be scored on every criterion", o.ID)
		}
	}
	return nil
}

// tieGrid보다 작은 점수 차이는 계산 오차로 본다.
const tieGrid = 1e-9

// Decide ranks the options by weighted score, marks options that are worse on every count and
// finds the smallest change of importance that would overturn the result.
// It costs O(options² × criteria) time, bounded by the limits above.
func Decide(topic string, draft DecisionDraft) (Decision, error) {
	topic = strings.TrimSpace(topic)
	if topic == "" {
		return Decision{}, errors.New("invalid decision: topic is required")
	}
	if err := draft.Validate(); err != nil {
		return Decision{}, err
	}

	criteria := slices.Clone(draft.Criteria)
	sum := 0.0
	for _, c := range criteria {
		sum += c.Weight
	}
	for i := range criteria {
		criteria[i].Weight /= sum
	}

	options := slices.Clone(draft.Options)
	for i := range options {
		options[i].Scores = orderScores(options[i].Scores, criteria)
		options[i].Total = 0
		for k, c := range criteria {
			options[i].Total += c.Weight * float64(options[i].Scores[k].Score)
		}
		// 더하는 순서에서 생기는 오차를 지워, 같은 점수를 정확히 같게 둔다.
		options[i].Total = math.Round(options[i].Total/tieGrid) * tieGrid
	}
	for i := range options {
		options[i].DominatedBy = dominator(options[i], options)
	}
	// 같은 점수면 뒤지는 대안을 뒤로, 그래도 같으면 ID 순으로 두어 입력 순서가 결과를 바꾸지 않게 한다.
	slices.SortFunc(options, func(a, b Option) int {
		return cmp.Or(
			cmp.Compare(b.Total, a.Total),
			cmp.Compare(min(1, len(a.DominatedBy)), min(1, len(b.DominatedBy))),
			cmp.Compare(a.ID, b.ID),
		)
	})
	var tied []string
	for _, o := range options[1:] {
		if o.Total == options[0].Total && o.DominatedBy == "" {
			tied = append(tied, o.ID)
		}
	}

	return Decision{
		Topic:         topic,
		Criteria:      criteria,
		Options:       options,
		RecommendedID: options[0].ID,
		TiedIDs:       tied,
		Flips:         flips(criteria, options),
		Views:         draft.Views,
		Caveats:       draft.Caveats,
	}, nil
}

func orderScores(scores []OptionScore, criteria []Criterion) []OptionScore {
	ordered := make([]OptionScore, len(criteria))
	for k, c := range criteria {
		ordered[k] = scores[slices.IndexFunc(scores, func(s OptionScore) bool { return s.CriterionID == c.ID })]
	}
	return ordered
}

// dominator returns the first option that is at least as good on every criterion and better on one.
func dominator(o Option, options []Option) string {
	found := ""
	for _, other := range options {
		better := false
		worse := false
		for k := range o.Scores {
			better = better || other.Scores[k].Score > o.Scores[k].Score
			worse = worse || other.Scores[k].Score < o.Scores[k].Score
		}
		if better && !worse && (found == "" || other.ID < found) {
			found = other.ID
		}
	}
	return found
}

// flips solves, per criterion, for the share x at which a rival ties with the winner when the other
// criteria keep their proportions: x·(win−rival) + (1−x)·(winRest−rivalRest) = 0.
func flips(criteria []Criterion, ranked []Option) []Flip {
	out := []Flip{}
	win := ranked[0]
	if ranked[1].Total == win.Total {
		return out // 이미 동점이라 바뀌는 지점이 없다. TiedIDs가 알린다.
	}
	for k, c := range criteria {
		best := Flip{ToShare: math.Inf(1)}
		for _, rival := range ranked[1:] {
			onThis := float64(win.Scores[k].Score - rival.Scores[k].Score)
			onRest := (win.Total - rival.Total - c.Weight*onThis) / (1 - c.Weight)
			if onThis*onRest >= 0 {
				continue // 이 기준의 비중만 바꿔서는 순위가 뒤집히지 않는다.
			}
			x := onRest / (onRest - onThis)
			if math.Abs(x-c.Weight) < math.Abs(best.ToShare-c.Weight) {
				best = Flip{CriterionID: c.ID, OptionID: rival.ID, FromShare: c.Weight, ToShare: x}
			}
		}
		if best.OptionID != "" {
			out = append(out, best)
		}
	}
	slices.SortStableFunc(out, func(a, b Flip) int {
		return cmp.Compare(math.Abs(a.ToShare-a.FromShare), math.Abs(b.ToShare-b.FromShare))
	})
	return out
}
