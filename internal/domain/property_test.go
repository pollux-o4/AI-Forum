package domain_test

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"testing"

	"ai-forum/internal/domain"
)

// TestForum002MergePreservesVotesAndContributions verifies that absorbing Q&A items
// in any order preserves total upvotes, the exact set of contributions, and retired sources.
func TestForum002MergePreservesVotesAndContributions(t *testing.T) {
	rng := rand.New(rand.NewPCG(20260401, 1))
	kinds := []domain.ContributionKind{
		domain.ContributionExperience,
		domain.ContributionAlternative,
		domain.ContributionSocialConvention,
		domain.ContributionBelief,
		domain.ContributionHeuristic,
	}

	for trial := range 100 {
		n := 2 + rng.IntN(6)
		items := make([]domain.QaBoardItem, n)
		wantVotes := 0
		wantContribs := map[string]bool{}
		cSeq := 0

		for i := range n {
			up := rng.IntN(20)
			wantVotes += up
			numC := rng.IntN(4)
			cs := make([]domain.AudienceContribution, numC)
			for j := range numC {
				cSeq++
				cid := fmt.Sprintf("c-%d-%d", trial, cSeq)
				cs[j] = domain.AudienceContribution{
					ID:       cid,
					AuthorID: fmt.Sprintf("aud-%d", rng.IntN(5)),
					Kind:     kinds[rng.IntN(len(kinds))],
					Body:     "의견 " + cid,
				}
				wantContribs[cid] = true
			}
			items[i] = domain.QaBoardItem{
				ID:            fmt.Sprintf("q-%d", i),
				Kind:          domain.QuestionDeeper,
				Prompt:        fmt.Sprintf("질문 %d", i),
				Upvotes:       up,
				Contributions: cs,
				Status:        domain.QaStatusOpen,
			}
		}

		// 무작위 순서로 첫 항목에 나머지 항목을 합친다.
		order := rng.Perm(n)
		target := &items[order[0]]
		for _, idx := range order[1:] {
			src := &items[idx]
			if err := target.Absorb(src, "2026-12-25T00:00:00Z"); err != nil {
				t.Fatalf("trial %d: Absorb failed: %v", trial, err)
			}
			if src.Status != domain.QaStatusMerged {
				t.Fatalf("trial %d: source %s status = %s, want merged", trial, src.ID, src.Status)
			}
			if len(src.Contributions) != 0 {
				t.Fatalf("trial %d: source %s kept %d contributions", trial, src.ID, len(src.Contributions))
			}
		}

		if target.Upvotes != wantVotes {
			t.Fatalf("trial %d: upvotes = %d, want %d", trial, target.Upvotes, wantVotes)
		}
		if slices.Contains(target.MergedFrom, target.ID) {
			t.Fatalf("trial %d: target %s listed itself in MergedFrom", trial, target.ID)
		}
		gotContribs := map[string]bool{}
		for _, c := range target.Contributions {
			if gotContribs[c.ID] {
				t.Fatalf("trial %d: duplicate contribution %s", trial, c.ID)
			}
			gotContribs[c.ID] = true
		}
		if len(gotContribs) != len(wantContribs) {
			t.Fatalf("trial %d: contribution count = %d, want %d", trial, len(gotContribs), len(wantContribs))
		}
		for cid := range wantContribs {
			if !gotContribs[cid] {
				t.Fatalf("trial %d: lost contribution %s", trial, cid)
			}
		}
		wantScore := float64(target.Upvotes) + float64(len(target.Contributions))*0.5
		if target.PriorityScore != wantScore {
			t.Fatalf("trial %d: priority_score = %v, want %v", trial, target.PriorityScore, wantScore)
		}
	}
}

// TestForum002PrioritizeQaBoardIsTotalOrderAndPure checks sorting order and non-mutation.
func TestForum002PrioritizeQaBoardIsTotalOrderAndPure(t *testing.T) {
	rng := rand.New(rand.NewPCG(20260402, 2))
	for trial := range 80 {
		n := rng.IntN(12)
		items := make([]domain.QaBoardItem, n)
		origIDs := make([]string, n)
		for i := range n {
			cs := make([]domain.AudienceContribution, rng.IntN(5))
			for j := range cs {
				cs[j] = domain.AudienceContribution{
					ID:   fmt.Sprintf("c-%d-%d", i, j),
					Kind: domain.ContributionBelief,
					Body: "b",
				}
			}
			items[i] = domain.QaBoardItem{
				ID:            fmt.Sprintf("q-%02d", rng.IntN(30)),
				Kind:          domain.QuestionDeeper,
				Prompt:        "p",
				Upvotes:       rng.IntN(5),
				Contributions: cs,
			}
			origIDs[i] = items[i].ID
		}

		ranked := domain.PrioritizeQaBoard(items)
		if len(ranked) != len(items) {
			t.Fatalf("trial %d: len = %d, want %d", trial, len(ranked), len(items))
		}
		for i := range items {
			if items[i].ID != origIDs[i] {
				t.Fatalf("trial %d: input slice was mutated", trial)
			}
		}
		for i := 1; i < len(ranked); i++ {
			a, b := ranked[i-1], ranked[i]
			if a.Upvotes < b.Upvotes {
				t.Fatalf("trial %d: upvotes out of order at %d", trial, i)
			}
			if a.Upvotes == b.Upvotes && len(a.Contributions) < len(b.Contributions) {
				t.Fatalf("trial %d: contribution count out of order at %d", trial, i)
			}
			if a.Upvotes == b.Upvotes && len(a.Contributions) == len(b.Contributions) && a.ID > b.ID {
				t.Fatalf("trial %d: id out of order at %d", trial, i)
			}
		}
	}
}

// TestData001ApplyUpvoteNeverNegative verifies upvote delta rejection keeps the count intact.
func TestData001ApplyUpvoteNeverNegative(t *testing.T) {
	rng := rand.New(rand.NewPCG(20260403, 3))
	item := domain.QaBoardItem{ID: "q-1", Kind: domain.QuestionDeeper, Prompt: "p"}
	for range 200 {
		before := item.Upvotes
		delta := rng.IntN(11) - 5
		err := item.ApplyUpvote(delta)
		if before+delta < 0 {
			if err == nil {
				t.Fatalf("expected error for %d + %d < 0", before, delta)
			}
			if item.Upvotes != before {
				t.Fatalf("upvotes mutated on rejected delta: %d -> %d", before, item.Upvotes)
			}
		} else {
			if err != nil {
				t.Fatalf("unexpected error for %d + %d >= 0: %v", before, delta, err)
			}
			if item.Upvotes != before+delta {
				t.Fatalf("upvotes = %d, want %d", item.Upvotes, before+delta)
			}
		}
	}
}

// TestForum003InsertPhasePreservesExistingPhases checks blueprint immutability and phase growth.
func TestForum003InsertPhasePreservesExistingPhases(t *testing.T) {
	rng := rand.New(rand.NewPCG(20260404, 4))
	bp := domain.DefaultStandardForumBlueprint()
	origLen := len(bp.Phases)
	cur := bp
	for i := range 20 {
		idx := rng.IntN(len(cur.Phases))
		spec := domain.PhaseSpec{
			ID:               fmt.Sprintf("dyn-%d", i),
			Stage:            domain.StagePanel,
			Title:            "보충",
			AllowDynamicNext: true,
		}
		next, err := cur.InsertPhase(idx, spec)
		if err != nil {
			t.Fatalf("insert %d failed: %v", i, err)
		}
		if len(next.Phases) != len(cur.Phases)+1 {
			t.Fatalf("insert %d: len = %d, want %d", i, len(next.Phases), len(cur.Phases)+1)
		}
		if next.Phases[idx+1].ID != spec.ID {
			t.Fatalf("insert %d: inserted phase not at %d", i, idx+1)
		}
		cur = next
	}
	if len(bp.Phases) != origLen {
		t.Fatalf("original blueprint mutated: len = %d, want %d", len(bp.Phases), origLen)
	}
}
