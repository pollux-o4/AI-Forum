package domain_test

import (
	"testing"

	"ai-forum/internal/domain"
)

func TestForum001StageTransitions(t *testing.T) {
	stages := domain.OrderedStages()
	if len(stages) != 4 {
		t.Fatalf("expected 4 stages, got %d", len(stages))
	}

	if !domain.CanTransition(domain.StageKeynote, domain.StagePresentation) {
		t.Fatal("expected keynote -> presentation to be allowed")
	}
	if !domain.CanTransition(domain.StagePresentation, domain.StagePanel) {
		t.Fatal("expected presentation -> panel to be allowed")
	}
	if !domain.CanTransition(domain.StagePanel, domain.StageQA) {
		t.Fatal("expected panel -> qa to be allowed")
	}

	if domain.CanTransition(domain.StageKeynote, domain.StageQA) {
		t.Fatal("expected skipping keynote -> qa to be rejected")
	}
	if domain.CanTransition(domain.StageQA, domain.StageKeynote) {
		t.Fatal("expected backward qa -> keynote transition to be rejected")
	}
}
