package mock

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"ai-forum/internal/domain"
)

func TestPresetsAndLineupDiversity(t *testing.T) {
	presets := Presets()
	if len(presets) != 3 {
		t.Fatalf("expected 3 presets, got %d", len(presets))
	}

	wantIDs := []string{"solo-ai-vs-saas", "oss-vs-frontier", "ai-eng-future"}
	for i, want := range wantIDs {
		p, ok := FindPreset(want)
		if !ok {
			t.Fatalf("preset %q not found", want)
		}
		if p.ID != presets[i].ID {
			t.Fatalf("expected preset[%d]=%q, got %q", i, want, p.ID)
		}
		if err := domain.ValidateLineupDiversity(p.Participants); err != nil {
			t.Fatalf("preset %q failed diversity check: %v", want, err)
		}
		if err := p.DefaultFrame.Validate(); err != nil {
			t.Fatalf("preset %q default frame invalid: %v", want, err)
		}
	}

	custom := BuildLineupForTopic("양자 컴퓨팅이 금융 암호화에 미치는 영향")
	if len(custom) != 5 {
		t.Fatalf("expected 5 custom participants, got %d", len(custom))
	}
	if err := domain.ValidateLineupDiversity(custom); err != nil {
		t.Fatalf("custom lineup failed diversity check: %v", err)
	}
}

func TestGenerateTurnAcrossStagesAndInterventions(t *testing.T) {
	d := NewDriver(0)
	p, ok := FindPreset("solo-ai-vs-saas")
	if !ok {
		t.Fatal("missing preset")
	}

	speaker := p.Participants[1]
	ctx := context.Background()

	// 1. Keynote
	kTurn, err := d.GenerateTurn(ctx, domain.TurnContext{
		SessionID: "sess-1",
		Topic:     p.Topic,
		Phase:     domain.PhaseSpec{ID: "p1", Stage: domain.StageKeynote},
		Speaker:   p.Participants[0],
		Frame:     &p.DefaultFrame,
	})
	if err != nil {
		t.Fatalf("keynote error: %v", err)
	}
	if kTurn.Act != domain.ActFrame || kTurn.Artifact != domain.ArtifactDiscussionFrame || kTurn.TokenCount <= 0 {
		t.Fatalf("unexpected keynote turn: %+v", kTurn)
	}

	// 2. Presentation
	prTurn, err := d.GenerateTurn(ctx, domain.TurnContext{
		SessionID: "sess-1",
		Topic:     p.Topic,
		Phase:     domain.PhaseSpec{ID: "p2", Stage: domain.StagePresentation},
		Speaker:   speaker,
	})
	if err != nil {
		t.Fatalf("presentation error: %v", err)
	}
	if prTurn.Act != domain.ActPresent || prTurn.Artifact != domain.ArtifactPresentationEvidence {
		t.Fatalf("unexpected presentation turn metadata: %+v", prTurn)
	}
	if len(prTurn.Evidence) != 2 || len(prTurn.NewIssues) < 1 || prTurn.InnerThought == "" {
		t.Fatalf("presentation turn missing structured outputs: %+v", prTurn)
	}

	// 3. Panel
	paTurn, err := d.GenerateTurn(ctx, domain.TurnContext{
		SessionID:   "sess-1",
		Topic:       p.Topic,
		Phase:       domain.PhaseSpec{ID: "p3", Stage: domain.StagePanel},
		Speaker:     p.Participants[2],
		KnownIssues: prTurn.NewIssues,
		RecentTurns: []domain.SpeechTurn{prTurn},
	})
	if err != nil {
		t.Fatalf("panel error: %v", err)
	}
	if paTurn.Act != domain.ActRebuttal || paTurn.TargetID != speaker.ID || paTurn.InnerThought == "" {
		t.Fatalf("unexpected panel turn: %+v", paTurn)
	}

	// 4. QA
	qaTurn, err := d.GenerateTurn(ctx, domain.TurnContext{
		SessionID: "sess-1",
		Topic:     p.Topic,
		Phase:     domain.PhaseSpec{ID: "p4", Stage: domain.StageQA},
		Speaker:   p.Participants[4],
	})
	if err != nil {
		t.Fatalf("qa error: %v", err)
	}
	if qaTurn.Act != domain.ActAnswer || qaTurn.Artifact != domain.ArtifactQAAnswers {
		t.Fatalf("unexpected qa turn: %+v", qaTurn)
	}

	// 5. Intervention: direct_rebuttal
	drTurn, err := d.GenerateTurn(ctx, domain.TurnContext{
		SessionID: "sess-1",
		Topic:     p.Topic,
		Phase:     domain.PhaseSpec{ID: "p3", Stage: domain.StagePanel},
		Speaker:   p.Participants[2],
		Intervention: &domain.Intervention{
			ID:       "iv-1",
			Kind:     domain.InterventionDirectRebuttal,
			TargetID: speaker.ID,
			Content:  "유지보수 비용 누락 반박",
		},
	})
	if err != nil {
		t.Fatalf("direct_rebuttal error: %v", err)
	}
	if drTurn.Act != domain.ActRebuttal || !strings.Contains(drTurn.Body, "유지보수 비용 누락 반박") {
		t.Fatalf("direct_rebuttal not reflected: %+v", drTurn)
	}

	// 6. Intervention: inject_issue
	iiTurn, err := d.GenerateTurn(ctx, domain.TurnContext{
		SessionID: "sess-1",
		Topic:     p.Topic,
		Phase:     domain.PhaseSpec{ID: "p3", Stage: domain.StagePanel},
		Speaker:   speaker,
		Intervention: &domain.Intervention{
			ID:      "iv-2",
			Kind:    domain.InterventionInjectIssue,
			Content: "SOC2 인증 기간 리스크",
		},
	})
	if err != nil {
		t.Fatalf("inject_issue error: %v", err)
	}
	if !strings.Contains(iiTurn.Body, "SOC2 인증 기간 리스크") || len(iiTurn.NewIssues) == 0 {
		t.Fatalf("inject_issue not reflected: %+v", iiTurn)
	}
}

func TestGenerateTurnContextCancellation(t *testing.T) {
	d := NewDriver(2 * time.Second)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()

	_, err := d.GenerateTurn(ctx, domain.TurnContext{
		SessionID: "sess-cancel",
		Topic:     "취소 테스트",
		Phase:     domain.PhaseSpec{ID: "p1", Stage: domain.StageKeynote},
		Speaker:   BuildLineupForTopic("취소 테스트")[0],
	})
	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("expected context.DeadlineExceeded, got %v", err)
	}
}
