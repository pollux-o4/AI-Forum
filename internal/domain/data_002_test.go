package domain_test

import (
	"encoding/json"
	"fmt"
	"math"
	"math/rand/v2"
	"slices"
	"testing"

	"ai-forum/internal/domain"
)

// Seeded generation keeps every run identical (F.I.R.S.T.: repeatable), and 600 drafts exceed the 500 cases asked for.
const decisionCases = 600

const (
	shareEps = 1e-7 // how far a criterion's share moves to probe a flip
	tieTol   = 1e-9 // below this margin two options are treated as tied and the case is skipped
)

func randomDraft(r *rand.Rand) domain.DecisionDraft {
	nc := domain.MinCriteria + r.IntN(domain.MaxCriteria-domain.MinCriteria+1)
	no := domain.MinOptions + r.IntN(domain.MaxOptions-domain.MinOptions+1)
	criteria := make([]domain.Criterion, nc)
	for k := range criteria {
		criteria[k] = domain.Criterion{ID: fmt.Sprintf("c%d", k), Name: fmt.Sprintf("기준 %d", k), Weight: 0.1 + r.Float64()*9.9}
	}
	options := make([]domain.Option, no)
	for i := range options {
		scores := make([]domain.OptionScore, nc)
		for k := range criteria {
			scores[k] = domain.OptionScore{CriterionID: criteria[k].ID, Score: domain.MinScore + r.IntN(domain.MaxScore-domain.MinScore+1), Reason: "이유"}
		}
		options[i] = domain.Option{ID: fmt.Sprintf("o%d", i), Title: fmt.Sprintf("안 %d", i), Summary: "요약", Scores: scores}
	}
	return domain.DecisionDraft{Criteria: criteria, Options: options}
}

// roundDraft uses small whole weights, as models usually answer. Ties are common here, unlike in randomDraft.
func roundDraft(r *rand.Rand) domain.DecisionDraft {
	draft := randomDraft(r)
	for k := range draft.Criteria {
		draft.Criteria[k].Weight = float64(1 + r.IntN(3))
	}
	return draft
}

func mustDecide(t *testing.T, draft domain.DecisionDraft) domain.Decision {
	t.Helper()
	dec, err := domain.Decide("주제", draft)
	if err != nil {
		t.Fatalf("valid draft rejected: %v\n%s", err, dump(draft))
	}
	return dec
}

func dump(v any) string {
	b, _ := json.Marshal(v)
	return string(b)
}

// shuffled returns the draft with criteria, options and each option's scores in a random order.
func shuffled(r *rand.Rand, d domain.DecisionDraft) domain.DecisionDraft {
	out := domain.DecisionDraft{
		Criteria: slices.Clone(d.Criteria),
		Options:  make([]domain.Option, len(d.Options)),
	}
	r.Shuffle(len(out.Criteria), func(i, j int) { out.Criteria[i], out.Criteria[j] = out.Criteria[j], out.Criteria[i] })
	for i, o := range d.Options {
		o.Scores = slices.Clone(o.Scores)
		r.Shuffle(len(o.Scores), func(a, b int) { o.Scores[a], o.Scores[b] = o.Scores[b], o.Scores[a] })
		out.Options[i] = o
	}
	r.Shuffle(len(out.Options), func(i, j int) { out.Options[i], out.Options[j] = out.Options[j], out.Options[i] })
	return out
}

// totalsAt recomputes every option's total when criterion k has share x and the others keep their proportions.
// It returns the option ids best first and the margin between the top two.
func totalsAt(dec domain.Decision, k int, x float64) (ranked []string, margin float64) {
	sk := dec.Criteria[k].Weight
	type scored struct {
		id    string
		total float64
	}
	list := make([]scored, len(dec.Options))
	for i, o := range dec.Options {
		total := 0.0
		for j, c := range dec.Criteria {
			share := x
			if j != k {
				share = c.Weight * (1 - x) / (1 - sk)
			}
			total += share * float64(o.Scores[j].Score)
		}
		list[i] = scored{o.ID, total}
	}
	slices.SortStableFunc(list, func(a, b scored) int {
		switch {
		case a.total > b.total:
			return -1
		case a.total < b.total:
			return 1
		}
		return 0
	})
	for _, s := range list {
		ranked = append(ranked, s.id)
	}
	return ranked, list[0].total - list[1].total
}

func TestWinnerIsNeverDominated(t *testing.T) {
	r := rand.New(rand.NewPCG(20261223, 4))
	for range decisionCases {
		dec := mustDecide(t, randomDraft(r))
		if dec.Options[0].DominatedBy != "" {
			t.Fatalf("winner %s is dominated by %s", dec.RecommendedID, dec.Options[0].DominatedBy)
		}
		for _, o := range dec.Options {
			if o.DominatedBy == "" {
				continue
			}
			// The mark itself must be true: the named option is at least as good everywhere and better somewhere.
			dom, _ := findOption(dec, o.DominatedBy)
			better := false
			for k := range o.Scores {
				if dom.Scores[k].Score < o.Scores[k].Score {
					t.Fatalf("%s marked dominated by %s, but %s is worse on %s", o.ID, dom.ID, dom.ID, o.Scores[k].CriterionID)
				}
				better = better || dom.Scores[k].Score > o.Scores[k].Score
			}
			if !better {
				t.Fatalf("%s marked dominated by %s, which is never better", o.ID, dom.ID)
			}
		}
	}
}

func findOption(dec domain.Decision, id string) (domain.Option, bool) {
	for _, o := range dec.Options {
		if o.ID == id {
			return o, true
		}
	}
	return domain.Option{}, false
}

func TestLopsidedWeightsNeverRecommendADominatedOption(t *testing.T) {
	r := rand.New(rand.NewPCG(20261223, 8))
	for range decisionCases {
		draft := randomDraft(r)
		draft.Criteria[0].Weight = 1e6
		for k := range draft.Criteria[1:] {
			draft.Criteria[k+1].Weight = 1e-6
		}
		if dec := mustDecide(t, draft); dec.Options[0].DominatedBy != "" {
			t.Fatalf("winner %s is dominated by %s\n%s", dec.RecommendedID, dec.Options[0].DominatedBy, dump(draft))
		}
	}
}

func TestEqualTotalsAreReportedAsATie(t *testing.T) {
	score := func(a, b int) []domain.OptionScore {
		return []domain.OptionScore{{CriterionID: "a", Score: a}, {CriterionID: "b", Score: b}}
	}
	dec := mustDecide(t, domain.DecisionDraft{
		Criteria: []domain.Criterion{{ID: "a", Name: "가", Weight: 1}, {ID: "b", Name: "나", Weight: 1}},
		Options:  []domain.Option{{ID: "x", Title: "엑스", Summary: "요약", Scores: score(5, 1)}, {ID: "y", Title: "와이", Summary: "요약", Scores: score(1, 5)}},
	})
	if !slices.Equal(dec.TiedIDs, []string{"y"}) || len(dec.Flips) != 0 {
		t.Fatalf("tied=%v flips=%v", dec.TiedIDs, dec.Flips)
	}
}

func TestWinnerSurvivesPermutationAndWeightScaling(t *testing.T) {
	r := rand.New(rand.NewPCG(20261223, 5))
	scales := []float64{1e-3, 0.5, 7, 1e3}
	skipped := 0
	for range decisionCases {
		draft := randomDraft(r)
		dec := mustDecide(t, draft)

		if got := mustDecide(t, shuffled(r, draft)).RecommendedID; got != dec.RecommendedID {
			t.Fatalf("permutation changed winner %s -> %s\n%s", dec.RecommendedID, got, dump(draft))
		}

		if dec.Options[0].Total-dec.Options[1].Total < tieTol {
			skipped++
			continue
		}
		scale := scales[r.IntN(len(scales))]
		scaled := draft
		scaled.Criteria = slices.Clone(draft.Criteria)
		for k := range scaled.Criteria {
			scaled.Criteria[k].Weight *= scale
		}
		if got := mustDecide(t, scaled).RecommendedID; got != dec.RecommendedID {
			t.Fatalf("scaling weights by %g changed winner %s -> %s\n%s", scale, dec.RecommendedID, got, dump(draft))
		}
	}
	t.Logf("scaling skipped %d tied drafts", skipped)
}

func TestFlipsSitOnTheRecommendationBoundary(t *testing.T) {
	r := rand.New(rand.NewPCG(20261223, 6))
	checked, skipped := 0, 0
	for i := range 2 * decisionCases {
		generate := randomDraft
		if i%2 == 1 {
			generate = roundDraft
		}
		dec := mustDecide(t, generate(r))
		for _, f := range dec.Flips {
			k := slices.IndexFunc(dec.Criteria, func(c domain.Criterion) bool { return c.ID == f.CriterionID })
			if k < 0 {
				t.Fatalf("flip names unknown criterion %q", f.CriterionID)
			}
			if math.Abs(f.FromShare-dec.Criteria[k].Weight) > 1e-12 {
				t.Fatalf("flip from_share %v != share %v", f.FromShare, dec.Criteria[k].Weight)
			}
			dir := math.Copysign(1, f.ToShare-f.FromShare)
			before, after := f.ToShare-dir*shareEps, f.ToShare+dir*shareEps
			if f.ToShare == f.FromShare || before <= 0 || after >= 1 {
				skipped++ // no side to probe: a tie at the current share, or the crossing sits on the edge
				continue
			}
			wBefore, mBefore := totalsAt(dec, k, before)
			wAfter, mAfter := totalsAt(dec, k, after)
			if mBefore < tieTol || mAfter < tieTol {
				skipped++ // a third option is too close to call
				continue
			}
			if wBefore[0] != dec.RecommendedID {
				t.Fatalf("before flip (%s=%v) winner %s, want %s\n%s", f.CriterionID, before, wBefore[0], dec.RecommendedID, dump(dec))
			}
			if wAfter[0] == dec.RecommendedID {
				t.Fatalf("after flip (%s=%v) winner still %s\n%s", f.CriterionID, after, wAfter[0], dump(dec))
			}
			checked++
		}
	}
	if checked == 0 {
		t.Fatal("no flip was checked")
	}
	t.Logf("checked %d flips, skipped %d", checked, skipped)
}

func TestValidateRejectsBrokenDrafts(t *testing.T) {
	r := rand.New(rand.NewPCG(20261223, 7))
	mutations := map[string]func(d *domain.DecisionDraft){
		"missing score": func(d *domain.DecisionDraft) {
			o := &d.Options[r.IntN(len(d.Options))]
			k := r.IntN(len(o.Scores))
			o.Scores = slices.Delete(o.Scores, k, k+1)
		},
		"duplicate score": func(d *domain.DecisionDraft) {
			o := &d.Options[r.IntN(len(d.Options))]
			o.Scores = append(o.Scores, o.Scores[r.IntN(len(o.Scores))])
		},
		"score out of range": func(d *domain.DecisionDraft) {
			s := &d.Options[r.IntN(len(d.Options))].Scores[0]
			s.Score = []int{0, 6, -3, 99}[r.IntN(4)]
		},
		"unknown criterion score": func(d *domain.DecisionDraft) {
			d.Options[0].Scores[0].CriterionID = "missing"
		},
		"duplicate criterion": func(d *domain.DecisionDraft) {
			d.Criteria[1].ID = d.Criteria[0].ID
		},
		"duplicate option": func(d *domain.DecisionDraft) {
			d.Options[1].ID = d.Options[0].ID
		},
		"blank criterion name": func(d *domain.DecisionDraft) {
			d.Criteria[0].Name = "  "
		},
		"too few criteria": func(d *domain.DecisionDraft) {
			d.Criteria = d.Criteria[:1]
		},
		"too few options": func(d *domain.DecisionDraft) {
			d.Options = d.Options[:1]
		},
		"too many options": func(d *domain.DecisionDraft) {
			for len(d.Options) <= domain.MaxOptions {
				d.Options = append(d.Options, d.Options[0])
			}
		},
		"NaN weight": func(d *domain.DecisionDraft) {
			d.Criteria[r.IntN(len(d.Criteria))].Weight = math.NaN()
		},
		"positive infinite weight": func(d *domain.DecisionDraft) {
			d.Criteria[r.IntN(len(d.Criteria))].Weight = math.Inf(1)
		},
		"negative infinite weight": func(d *domain.DecisionDraft) {
			d.Criteria[r.IntN(len(d.Criteria))].Weight = math.Inf(-1)
		},
		"zero weight": func(d *domain.DecisionDraft) {
			d.Criteria[r.IntN(len(d.Criteria))].Weight = 0
		},
		"negative weight": func(d *domain.DecisionDraft) {
			d.Criteria[r.IntN(len(d.Criteria))].Weight = -r.Float64() - 1e-9
		},
		"weight above limit": func(d *domain.DecisionDraft) {
			d.Criteria[r.IntN(len(d.Criteria))].Weight = 1e6 + 1
		},
	}
	names := slices.Sorted(func(yield func(string) bool) {
		for name := range mutations {
			if !yield(name) {
				return
			}
		}
	})
	for _, name := range names {
		for range 40 {
			draft := randomDraft(r)
			if err := draft.Validate(); err != nil {
				t.Fatalf("base draft invalid: %v", err)
			}
			mutations[name](&draft)
			if err := draft.Validate(); err == nil {
				t.Fatalf("%s accepted\n%s", name, dump(draft))
			}
		}
	}
}
