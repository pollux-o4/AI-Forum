package domain_test

import (
	"testing"

	"ai-forum/internal/domain"
)

func TestForum001OpeningFramePresentationSegmentsAndTurnReuse(t *testing.T) {
	t.Run("opening frame may be authored by human user or moderator AI", func(t *testing.T) {
		humanFrame := domain.DiscussionFrame{
			FramedBy:      domain.FrameByUser,
			CoreQuestions: []string{"1인 AI 스타트업은 기존 SaaS 가격 구조를 대체할 수 있는가?"},
			TensionAxes:   []string{"속도 vs 신뢰성"},
		}
		if err := humanFrame.Validate(); err != nil {
			t.Fatalf("expected user-authored frame to pass, got: %v", err)
		}

		modFrame := domain.DiscussionFrame{
			FramedBy:      domain.FrameByModeratorAI,
			CoreQuestions: []string{"핵심 해자는 모델인가 워크플로인가?"},
		}
		if err := modFrame.Validate(); err != nil {
			t.Fatalf("expected moderator-authored frame to pass, got: %v", err)
		}

		invalid := domain.DiscussionFrame{FramedBy: "unknown"}
		if err := invalid.Validate(); err == nil {
			t.Fatal("expected invalid frame author to fail")
		}
	})

	t.Run("presentation requires both monologue segment and core evidence/issues segment", func(t *testing.T) {
		valid := domain.PresentationArtifact{
			SpeakerID: "p1",
			Subtopic:  "배포 경제학",
			Monologue: "추론 단가 하락이 마이크로 버티컬 제품의 손익분기점을 바꿨다.",
			Evidence:  []domain.Evidence{{ID: "ev-1", Summary: "토큰 단가 18개월간 80% 하락"}},
			Issues:    []domain.Issue{{ID: "iss-1", Title: "유지보수 비용 역전", RaisedBy: "p1"}},
		}
		if err := valid.Validate(); err != nil {
			t.Fatalf("expected complete 2-segment presentation to pass, got: %v", err)
		}

		missingEvidence := valid
		missingEvidence.Evidence = nil
		if err := missingEvidence.Validate(); err == nil {
			t.Fatal("expected presentation without evidence segment to be rejected")
		}
	})

	t.Run("expert AI reuses turn thread across presentation, panel, and Q&A", func(t *testing.T) {
		state := domain.ReusableTurnState{
			ParticipantID: "p1",
			TurnThreadID:  "thread-p1",
		}
		state.Reuse("발표: 추론 단가 하락 근거 제시", "마이크로 버티컬 수익화 가능")
		state.Reuse("패널: 보안 비용 반론에 자동화 감사 대안 제시", "자동 감사로 고정비 절감")

		if state.TurnThreadID != "thread-p1" || state.TurnCount != 2 || len(state.ActiveClaims) != 2 {
			t.Fatalf("unexpected reusable turn state: %+v", state)
		}
	})
}

func TestForum002CompoundingQaBoardAndHigherOrderAnswer(t *testing.T) {
	itemA := domain.QaBoardItem{
		ID:      "qa-1",
		IssueID: "iss-1",
		Kind:    domain.QuestionCounterOpinion,
		Prompt:  "현장에서는 무료 오픈소스보다 책임 소재가 명확한 벤더를 선호하지 않나?",
	}
	contributions := []domain.AudienceContribution{
		{ID: "c1", AuthorID: "aud-1", Kind: domain.ContributionExperience, Body: "B2B 도입 시 SLA 없는 툴은 보안 심사 탈락"},
		{ID: "c2", AuthorID: "aud-2", Kind: domain.ContributionSocialConvention, Body: "기업 소프트웨어는 비싸야 믿을 수 있다는 통념"},
		{ID: "c3", AuthorID: "aud-3", Kind: domain.ContributionBelief, Body: "1인 개발자는 장기 지원이 불가능하다는 관념"},
		{ID: "c4", AuthorID: "aud-4", Kind: domain.ContributionHeuristic, Body: "핵심 업무는 3년 이상 된 벤더만 채택하는 휴리스틱"},
		{ID: "c5", AuthorID: "aud-5", Kind: domain.ContributionAlternative, Body: "로컬 실행 + 오픈소스 + 유료 SLA 보험 조합 대안"},
	}
	for _, c := range contributions {
		if err := itemA.AddContribution(c); err != nil {
			t.Fatalf("expected contribution %s to succeed, got: %v", c.Kind, err)
		}
	}
	if err := itemA.ApplyUpvote(12); err != nil {
		t.Fatalf("expected upvote to succeed, got: %v", err)
	}
	if err := itemA.ApplyUpvote(-20); err == nil {
		t.Fatal("expected negative upvote total to be rejected")
	}

	itemB := domain.QaBoardItem{
		ID:      "qa-2",
		IssueID: "iss-1",
		Kind:    domain.QuestionDeeper,
		Prompt:  "가격 모델이 좌석 기반에서 결과물 기반으로 바뀌면 계약 분쟁은 어떻게 푸나?",
		Upvotes: 18,
	}

	ranked := domain.PrioritizeQaBoard([]domain.QaBoardItem{itemA, itemB})
	if ranked[0].ID != "qa-2" || ranked[1].ID != "qa-1" {
		t.Fatalf("expected upvote priority qa-2 -> qa-1, got %s -> %s", ranked[0].ID, ranked[1].ID)
	}

	err := itemA.AttachHigherOrderAnswer(domain.HigherOrderAnswer{
		SpeakerID:               "p1",
		ConventionAudit:         "고비용=신뢰 통념은 소스 비공개 환경에서만 유효",
		TradeoffAnalysis:        "초기 신뢰 비용 vs 감사 가능성·종속 회피",
		ElevatedSynthesis:       "1인 도구는 코드 투명성과 표준 SLA 보증 레이어를 분리해 엔터프라이즈 신뢰 장벽을 넘는다.",
		ReferencedContributions: []string{"c1", "c2", "c4", "c5"},
	})
	if err != nil {
		t.Fatalf("expected higher-order answer to attach cleanly, got: %v", err)
	}
}
