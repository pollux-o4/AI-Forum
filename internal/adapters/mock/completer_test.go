package mock

import (
	"bytes"
	"context"
	"encoding/json"
	"strings"
	"testing"

	"ai-forum/internal/domain"
)

func TestCompleterDrivesDecideToAHonestTradeOff(t *testing.T) {
	ctx := context.Background()
	done, err := Completer{}.Complete(ctx, domain.Prompt{Engine: domain.EngineDemo})
	if err != nil {
		t.Fatal(err)
	}
	again, err := Completer{}.Complete(ctx, domain.Prompt{Engine: domain.EngineDemo})
	if err != nil || !bytes.Equal(done.JSON, again.JSON) {
		t.Fatalf("completer must be deterministic: %v", err)
	}

	var draft domain.DecisionDraft
	if err := json.Unmarshal(done.JSON, &draft); err != nil {
		t.Fatal(err)
	}
	dec, err := domain.Decide("주제", draft)
	if err != nil {
		t.Fatalf("demo draft must be a valid decision: %v", err)
	}

	if len(dec.Criteria) != 4 || len(dec.Options) != 3 {
		t.Fatalf("want 4 criteria and 3 options, got %d and %d", len(dec.Criteria), len(dec.Options))
	}
	if dec.RecommendedID != "small-first" {
		t.Fatalf("recommended = %q, want small-first", dec.RecommendedID)
	}
	if dec.Options[0].DominatedBy != "" {
		t.Fatalf("winner is dominated by %q", dec.Options[0].DominatedBy)
	}
	if len(dec.Flips) == 0 {
		t.Fatal("demo table must have at least one flip")
	}
	if !strings.HasPrefix(dec.Caveats[0], "예시 대본으로 작성한 결과입니다. 실제 분석이 아닙니다.") {
		t.Fatalf("first caveat must disclose the demo: %q", dec.Caveats[0])
	}

	// The winner must trade off: it is not the best option on every criterion.
	winner := dec.Options[0]
	bestSomewhere := false
	for k := range winner.Scores {
		for _, o := range dec.Options[1:] {
			if o.Scores[k].Score > winner.Scores[k].Score {
				bestSomewhere = true
			}
		}
	}
	if !bestSomewhere {
		t.Fatal("winner must be beaten by another option on some criterion")
	}
	for _, o := range dec.Options {
		for _, s := range o.Scores {
			if strings.TrimSpace(s.Reason) == "" {
				t.Fatalf("option %s has an empty reason on %s", o.ID, s.CriterionID)
			}
		}
	}
}

func TestCompleterStopsWhenCancelled(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := (Completer{}).Complete(ctx, domain.Prompt{}); err == nil {
		t.Fatal("a cancelled context must return its error")
	}
}
