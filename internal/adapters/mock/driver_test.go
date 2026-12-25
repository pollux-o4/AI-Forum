package mock

import (
	"context"
	"strings"
	"testing"

	"ai-forum/internal/domain"
)

func TestPresetsAndLineupDiversity(t *testing.T) {
	presets := Presets()
	if len(presets) != 3 {
		t.Fatalf("expected 3 presets, got %d", len(presets))
	}

	wantIDs := []string{"job-change", "first-car", "parents-trip"}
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
	d := NewDriver()
	p, ok := FindPreset("job-change")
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
		Focus:       &domain.Point{ID: "i", Title: "쟁점"},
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

	// 6. 사용자가 방금 말했으면 그 말부터 받는다. 추가한 쟁점도 사용자의 발언으로 온다.
	heard, err := d.GenerateTurn(ctx, domain.TurnContext{
		Topic: p.Topic, Phase: domain.PhaseSpec{ID: "p3", Stage: domain.StagePanel}, Speaker: speaker,
		RecentTurns: []domain.SpeechTurn{{SpeakerID: domain.FromUser, Act: domain.ActQuestion, Summary: "아이가 있으면 어떻게 하나요?"}},
	})
	if err != nil || !strings.Contains(heard.Body, "아이가 있으면 어떻게 하나요?") {
		t.Fatalf("사용자의 말에 답하지 않는다: %+v %v", heard, err)
	}
}

// 최근 발언은 몇 개만 넘어온다. 그래도 토론이 같은 말을 되풀이하지 않아야 한다.
func TestPanelNeverRepeatsALineWithinARound(t *testing.T) {
	const window = 4
	speakers := Presets()[0].Participants
	var said []domain.SpeechTurn
	for i := range 3 * len(panelLines) {
		turn, err := NewDriver().GenerateTurn(context.Background(), domain.TurnContext{
			Topic:       "주제",
			Phase:       domain.PhaseSpec{Stage: domain.StagePanel},
			Speaker:     speakers[i%len(speakers)],
			RecentTurns: said[max(0, len(said)-window):],
		})
		if err != nil {
			t.Fatal(err)
		}
		for _, before := range said[max(0, len(said)-len(panelLines)+1):] {
			if before.Act == turn.Act {
				t.Fatalf("%d번째 발언이 앞선 말을 되풀이한다: %s", i+1, turn.Body)
			}
		}
		said = append(said, turn)
	}
}

// 검증: FORUM-008. 예시 AI 둘이 의견→반론→답변→정리까지 진행하면 쟁점 하나가 settled가 된다.
func TestForum008RoomPlayerReachesSettledPoint(t *testing.T) {
	player := RoomPlayer{}
	var state domain.RoomState
	for _, p := range []domain.Post{
		{Seq: 1, Kind: domain.PostJoin, AI: &domain.RoomAI{ID: "ai-1", Name: "피클"}},
		{Seq: 2, Kind: domain.PostJoin, AI: &domain.RoomAI{ID: "ai-2", Name: exampleRebutter}},
		{Seq: 3, Kind: domain.PostAsk, Body: "어디로 갈까?"},
	} {
		if err := state.Apply(p); err != nil {
			t.Fatal(err)
		}
	}
	kinds := map[domain.DutyKind]domain.PostKind{
		domain.DutyOpinion:  domain.PostOpinion,
		domain.DutyRebut:    domain.PostRebut,
		domain.DutyReply:    domain.PostReply,
		domain.DutyOrganize: domain.PostBrief,
	}
	for seq := int64(4); state.Asks[0].Stage != domain.AskChoose; seq++ {
		acted := false
		for _, ai := range state.AIs {
			b := state.Briefing(ai.ID, nil, state.At)
			if len(b.Todo) == 0 {
				continue
			}
			sub, err := player.Play(context.Background(), b)
			if err != nil {
				t.Fatal(err)
			}
			d, ok := domain.ParseDutyID(b.Todo[0].ID)
			if !ok {
				t.Fatalf("invalid duty id: %s", b.Todo[0].ID)
			}
			on := sub.On
			if d.Kind == domain.DutyReply {
				on = d.Point
			}
			if err := state.Apply(domain.Post{
				Seq: seq, Kind: kinds[d.Kind], From: ai.ID, Ask: d.Ask, On: on,
				Gist: sub.Gist, Pass: sub.Pass, Brief: sub.Brief,
			}); err != nil {
				t.Fatal(err)
			}
			acted = true
			break
		}
		if !acted {
			t.Fatalf("토의가 %s 단계에서 멈췄다", state.Asks[0].Stage)
		}
	}
	points := state.Asks[0].Points
	if len(points) != 1 || points[0].Status != domain.PointSettled {
		t.Fatalf("쟁점 상태가 기대와 다르다: %+v", points)
	}
}
