package app

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"ai-forum/internal/domain"
)

// cannedModel returns one fixed answer and records what it was asked.
type cannedModel struct {
	answer string
	err    error
	asked  []domain.Prompt
}

func (m *cannedModel) Complete(_ context.Context, p domain.Prompt) (domain.Completion, error) {
	m.asked = append(m.asked, p)
	if m.err != nil {
		return domain.Completion{}, m.err
	}
	return domain.Completion{JSON: json.RawMessage(m.answer), Tokens: 321}, nil
}

func hostedRequest() domain.TurnContext {
	return domain.TurnContext{
		SessionID: "s",
		Engine:    domain.EngineLight,
		Topic:     "회사 메신저를 바꿀지",
		Phase:     domain.PhaseSpec{ID: "phase-present", Stage: domain.StagePresentation},
		Speaker: domain.Participant{
			ID:          "p-a",
			Name:        "Architect A",
			Role:        domain.RolePresenter,
			Perspective: domain.Perspective{Lens: "reliability", Stance: "cautious", ProvocationLevel: 40},
		},
	}
}

const cannedSpeech = `{
  "act": "present",
  "summary": "기존 메신저를 유지해야 합니다.",
  "body": "이전 도구는 검증됐습니다. 전환 비용이 먼저 드러나야 합니다.",
  "inner_thought": "전환 비용을 모르는 상태에서 바꾸면 안 된다.",
  "evidence": ["사용 기록은 1년치가 남아 있다"],
  "issues": ["전환 기간 동안의 장애 대응"]
}`

func Test_hosted_driver_turns_a_canned_answer_into_a_valid_turn(t *testing.T) {
	model := &cannedModel{answer: cannedSpeech}
	req := hostedRequest()

	turn, err := HostedDriver{Models: model, Meter: &callCount{}}.GenerateTurn(context.Background(), req)
	if err != nil {
		t.Fatal(err)
	}
	expect(t, "speaker", turn.SpeakerID, "p-a")
	expect(t, "act", turn.Act, domain.ActPresent)
	expect(t, "summary", turn.Summary, "기존 메신저를 유지해야 합니다.")
	expect(t, "inner thought", turn.InnerThought, "전환 비용을 모르는 상태에서 바꾸면 안 된다.")
	expect(t, "tokens", turn.TokenCount, 321)

	if len(turn.Evidence) != 1 || turn.Evidence[0].Summary != "사용 기록은 1년치가 남아 있다" {
		t.Fatalf("evidence not carried over: %+v", turn.Evidence)
	}
	if len(turn.NewIssues) != 1 || turn.NewIssues[0].Title != "전환 기간 동안의 장애 대응" {
		t.Fatalf("issues not carried over: %+v", turn.NewIssues)
	}

	if len(model.asked) != 1 {
		t.Fatalf("want one model call, got %d", len(model.asked))
	}
	p := model.asked[0]
	expect(t, "engine", p.Engine, domain.EngineLight)
	expect(t, "seat is stable for one speaker", p.Seat, seatNumber("p-a"))
	if !strings.Contains(p.User, "<자료>") || !strings.Contains(p.User, "Architect A") {
		t.Fatalf("user prompt must quote the speaker and the material: %q", p.User)
	}
}

func Test_hosted_driver_keeps_the_speaker_the_service_chose(t *testing.T) {
	model := &cannedModel{answer: strings.Replace(cannedSpeech, `"act": "present",`, `"act": "present", "speaker_id": "someone-else",`, 1)}
	o := NewOrchestrator(newMemStore(), HostedDriver{Models: model, Meter: &callCount{}}, nil, nil)
	turn, err := o.compose(context.Background(), hostedRequest())
	if err != nil {
		t.Fatal(err)
	}
	expect(t, "speaker", turn.SpeakerID, "p-a")
	if turn.NewIssues[0].RaisedBy != "p-a" {
		t.Fatalf("issue must be raised by the real speaker, got %q", turn.NewIssues[0].RaisedBy)
	}
}

func Test_hosted_driver_rejects_unusable_answers(t *testing.T) {
	failure := errors.New("provider down")
	cases := map[string]*cannedModel{
		"empty body":     {answer: `{"act":"present","summary":"s","body":"   ","inner_thought":"","evidence":[],"issues":[]}`},
		"missing body":   {answer: `{"act":"present","summary":"s","inner_thought":"","evidence":[],"issues":[]}`},
		"malformed JSON": {answer: `{"act":"present",`},
		"provider error": {err: failure},
	}
	for name, model := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := HostedDriver{Models: model, Meter: &callCount{}}.GenerateTurn(context.Background(), hostedRequest())
			if err == nil {
				t.Fatal("unusable answer must be an error")
			}
			if name == "provider error" && !errors.Is(err, failure) {
				t.Fatalf("provider error must be kept in the chain: %v", err)
			}
		})
	}
}

func Test_hosted_driver_bounds_what_users_can_make_a_model_read(t *testing.T) {
	long := strings.Repeat("긴 글 ", 20_000)
	req := hostedRequest()
	req.Speaker.Name, req.Speaker.Perspective.Stance = long, long
	req.Intervention = &domain.Intervention{Content: long}
	model := &cannedModel{answer: cannedSpeech}
	if _, err := (HostedDriver{Models: model, Meter: &callCount{}}).GenerateTurn(context.Background(), req); err != nil {
		t.Fatal(err)
	}
	if got := len([]rune(model.asked[0].User)); got > maxMaterialRunes+4*maxPersonaRunes {
		t.Fatalf("prompt has %d characters", got)
	}
}

// callCount is an in-memory CallMeter.
type callCount struct{ n atomic.Int64 }

func (c *callCount) CountCall(_ context.Context, _ string, limit int) (bool, error) {
	return c.n.Add(1) <= int64(limit), nil
}

// A model that never answers cannot be asked without end: the forum finishes at the call limit.
func Test_forum_006_failing_model_calls_are_bounded(t *testing.T) {
	model := &cannedModel{err: errors.New("down")}
	store, ledger := newMemStore(), newMemLedger("acc", 100)
	orch := NewOrchestrator(store, HostedDriver{Models: model, Meter: &callCount{}}, nil, nil, WithLedger(ledger))
	if _, err := orch.CreateSession(t.Context(), CreateSessionInput{
		ID: "s", OwnerID: "acc", Engine: domain.EngineLight, Topic: "주제", Participants: testParticipants(),
	}); err != nil {
		t.Fatal(err)
	}
	for range 10 * maxHostedCalls {
		_, _ = orch.StepNext(t.Context(), "s")
	}
	expect(t, "model calls", len(model.asked), maxHostedCalls)
	session, err := store.GetSession(t.Context(), "s")
	if err != nil {
		t.Fatal(err)
	}
	expect(t, "status", session.Status, domain.StatusCompleted)
}

// flakyPresenter fails for one speaker until told otherwise, and counts everyone's speeches.
type flakyPresenter struct {
	mu     sync.Mutex
	down   string
	spoken map[string]int
}

func (d *flakyPresenter) GenerateTurn(_ context.Context, req domain.TurnContext) (domain.SpeechTurn, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if req.Speaker.ID == d.down {
		return domain.SpeechTurn{}, errors.New("down")
	}
	d.spoken[req.Speaker.ID]++
	return domain.SpeechTurn{SpeakerID: req.Speaker.ID, Summary: "요약", Body: "발언"}, nil
}

// setDown starts the count over. Speeches prepared ahead may still be running.
func (d *flakyPresenter) setDown(id string) {
	d.mu.Lock()
	defer d.mu.Unlock()
	clear(d.spoken)
	d.down = id
}

func Test_forum_003_presenters_who_spoke_are_not_asked_again(t *testing.T) {
	var presenters []string
	for _, p := range testParticipants() {
		if p.Role == domain.RolePresenter {
			presenters = append(presenters, p.ID)
		}
	}
	driver := &flakyPresenter{spoken: map[string]int{}}
	store := newMemStore()
	orch := NewOrchestrator(store, driver, nil, nil)
	if _, err := orch.CreateSession(t.Context(), CreateSessionInput{ID: "s", Topic: "주제", Participants: testParticipants()}); err != nil {
		t.Fatal(err)
	}
	if _, err := orch.StepNext(t.Context(), "s"); err != nil { // 개회
		t.Fatal(err)
	}
	driver.setDown(presenters[0])
	if _, err := orch.StepNext(t.Context(), "s"); err == nil {
		t.Fatal("a missing presentation must be reported")
	}
	driver.mu.Lock()
	driver.down = ""
	driver.mu.Unlock()
	if _, err := orch.StepNext(t.Context(), "s"); err != nil {
		t.Fatal(err)
	}
	for _, id := range presenters {
		expect(t, id, driver.spoken[id], 1)
	}
}
