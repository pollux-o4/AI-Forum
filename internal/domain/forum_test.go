package domain_test

import (
	"testing"

	"ai-forum/internal/domain"
)

func TestForum001StageTransitionsAndRequiredArtifacts(t *testing.T) {
	bp := domain.DefaultStandardForumBlueprint()
	if len(bp.Phases) != 4 {
		t.Fatalf("expected 4 standard phases, got %d", len(bp.Phases))
	}
	if bp.Phases[1].ExecutionMode != domain.ExecBlindParallel {
		t.Fatalf("expected presentations to run in blind_parallel mode, got %s", bp.Phases[1].ExecutionMode)
	}

	// Cannot leave keynote without DiscussionFrame unless user overrides.
	empty := map[domain.ArtifactKey]bool{}
	if err := bp.ValidateAdvance(0, 1, empty, false); err == nil {
		t.Fatal("expected keynote -> presentation without discussion_frame to be rejected")
	}
	if err := bp.ValidateAdvance(0, 1, empty, true); err != nil {
		t.Fatalf("expected user override to allow advance, got: %v", err)
	}

	// With DiscussionFrame present, advancing to presentation succeeds.
	produced := map[domain.ArtifactKey]bool{domain.ArtifactDiscussionFrame: true}
	if err := bp.ValidateAdvance(0, 1, produced, false); err != nil {
		t.Fatalf("expected valid keynote -> presentation advance, got: %v", err)
	}

	// Cannot leave presentation without evidence/issues artifact.
	if err := bp.ValidateAdvance(1, 2, produced, false); err == nil {
		t.Fatal("expected presentation -> panel without presentation_evidence to be rejected")
	}
	produced[domain.ArtifactPresentationEvidence] = true
	if err := bp.ValidateAdvance(1, 2, produced, false); err != nil {
		t.Fatalf("expected valid presentation -> panel advance, got: %v", err)
	}

	if domain.CanTransition(domain.StageKeynote, domain.StageQA) {
		t.Fatal("expected skipping keynote -> qa to be rejected")
	}
}

func TestForum003BlueprintExtensibilityAndDiversity(t *testing.T) {
	t.Run("supports dynamic insertion of a 2nd panel round after Q&A", func(t *testing.T) {
		bp := domain.DefaultStandardForumBlueprint()
		extended, err := bp.InsertPhase(2, domain.PhaseSpec{
			ID:               "supplemental-presentation",
			Stage:            domain.StagePresentation,
			Title:            "긴급 보충 발표",
			Purpose:          "패널 토의 중 제기된 데이터 공백 보강",
			ExecutionMode:    domain.ExecSequential,
			RequiredArtifact: domain.ArtifactPresentationEvidence,
			AllowDynamicNext: true,
		})
		if err != nil {
			t.Fatalf("expected dynamic phase insertion to succeed, got: %v", err)
		}
		if len(extended.Phases) != 5 || extended.Phases[3].ID != "supplemental-presentation" {
			t.Fatalf("unexpected extended phases: %+v", extended.Phases)
		}
	})

	t.Run("rejects echo-chamber lineup with identical lenses", func(t *testing.T) {
		homogeneous := []domain.Participant{
			{
				ID:   "p1",
				Name: "낙관론자 A",
				Role: domain.RolePresenter,
				Perspective: domain.Perspective{
					Domain:           "AI",
					Lens:             "optimistic-growth",
					ProvocationLevel: 30,
				},
			},
			{
				ID:   "p2",
				Name: "낙관론자 B",
				Role: domain.RoleGuestPanelist,
				Perspective: domain.Perspective{
					Domain:           "SaaS",
					Lens:             "Optimistic-Growth",
					ProvocationLevel: 40,
				},
			},
		}
		if err := domain.ValidateLineupDiversity(homogeneous); err == nil {
			t.Fatal("expected single-lens lineup to be rejected as echo chamber")
		}
	})

	t.Run("accepts diverse lineup including presenter and guest panelist", func(t *testing.T) {
		diverse := []domain.Participant{
			{
				ID:   "k1",
				Name: "기조연설자",
				Role: domain.RoleKeynoteSpeaker,
				Perspective: domain.Perspective{
					Domain:           "산업 전략",
					Lens:             "systems-framing",
					ProvocationLevel: 40,
				},
			},
			{
				ID:       "p1",
				Name:     "현장 창업자",
				Role:     domain.RolePresenter,
				Subtopic: "1인 AI 제품 배포 경제학",
				Perspective: domain.Perspective{
					Domain:           "스타트업",
					Lens:             "pragmatic-builder",
					ProvocationLevel: 65,
				},
			},
			{
				ID:   "g1",
				Name: "보안·규제 감사자",
				Role: domain.RoleGuestPanelist,
				Perspective: domain.Perspective{
					Domain:           "보안/거버넌스",
					Lens:             "skeptical-auditor",
					ProvocationLevel: 80,
				},
			},
		}
		if err := domain.ValidateLineupDiversity(diverse); err != nil {
			t.Fatalf("expected diverse lineup with guest panelist to pass, got: %v", err)
		}
	})
}
