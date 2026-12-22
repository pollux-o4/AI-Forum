package mock

import (
	"context"
	"fmt"
	"strings"

	"ai-forum/internal/domain"
)

// Driver is a deterministic local implementation of domain.AgentDriver that produces
// contrasting Korean forum speeches without calling external AI providers.
type Driver struct{}

// NewDriver constructs a mock AgentDriver without artificial latency.
func NewDriver() *Driver {
	return &Driver{}
}

// GenerateTurn implements domain.AgentDriver with stage-aware Korean debate content.
func (d *Driver) GenerateTurn(ctx context.Context, req domain.TurnContext) (domain.SpeechTurn, error) {
	if err := ctx.Err(); err != nil {
		return domain.SpeechTurn{}, err
	}

	var turn domain.SpeechTurn
	switch req.Phase.Stage {
	case domain.StageKeynote:
		turn = buildKeynoteTurn(req)
	case domain.StagePresentation:
		turn = buildPresentationTurn(req)
	case domain.StagePanel:
		turn = buildPanelTurn(req)
	case domain.StageQA:
		turn = buildQATurn(req)
	default:
		turn = buildPanelTurn(req)
	}

	if req.Intervention != nil {
		applyIntervention(&turn, req)
	}

	turn.SpeakerID = req.Speaker.ID
	turn.TokenCount = estimateTokens(turn.Body)
	return turn, nil
}

func buildKeynoteTurn(req domain.TurnContext) domain.SpeechTurn {
	topic := strings.TrimSpace(req.Topic)
	if topic == "" {
		topic = "AI 시대 핵심 쟁점"
	}
	axes := "속도·혁신 vs 신뢰·운영 가능성"
	if req.Frame != nil && len(req.Frame.TensionAxes) > 0 {
		axes = strings.Join(req.Frame.TensionAxes, " / ")
	}
	summary := fmt.Sprintf("[%s] 기조 프레이밍: %s", req.Speaker.Name, axes)
	body := fmt.Sprintf(
		"오늘 포럼의 주제는 \"%s\"입니다. 저는 %s 관점에서 이 논의가 단순한 낙관·비관의 대립으로 흐르지 않도록 핵심 긴장 축을 정리하겠습니다. "+
			"우리가 끝까지 붙들어야 할 축은 %s입니다. 이어지는 발표에서는 각 연사가 서로의 주장을 보지 않은 채 독립적인 근거와 쟁점을 제시해 주시길 바랍니다.",
		topic,
		safeLens(req.Speaker),
		axes,
	)
	return domain.SpeechTurn{
		Act:          domain.ActFrame,
		Summary:      summary,
		Body:         body,
		InnerThought: "양측이 같은 용어를 다르게 쓰지 않도록 프레임 경계를 먼저 고정하자.",
		Artifact:     domain.ArtifactDiscussionFrame,
	}
}

func buildPresentationTurn(req domain.TurnContext) domain.SpeechTurn {
	lens := safeLens(req.Speaker)
	subtopic := strings.TrimSpace(req.Speaker.Subtopic)
	if subtopic == "" {
		subtopic = req.Topic
	}
	speakerID := req.Speaker.ID
	ev1 := domain.Evidence{
		ID:        fmt.Sprintf("ev-%s-1", speakerID),
		Summary:   fmt.Sprintf("%s 관점에서 관찰된 핵심 지표: 초기 전환 비용보다 반복 개선 속도가 3배 이상 빠르게 작용함", lens),
		SourceRef: "mock://field-benchmark/2026",
	}
	ev2 := domain.Evidence{
		ID:        fmt.Sprintf("ev-%s-2", speakerID),
		Summary:   fmt.Sprintf("%s 기준의 현장 제약: 실제 도입 단계에서 보안·운영·유통 비용이 의사결정의 절반 이상을 차지함", req.Speaker.Perspective.Domain),
		SourceRef: "mock://case-study/enterprise-audit",
	}
	issue1 := domain.Issue{
		ID:          fmt.Sprintf("iss-%s-1", speakerID),
		Title:       fmt.Sprintf("%s의 지속 가능성", subtopic),
		Description: fmt.Sprintf("%s 관점에서 볼 때 단기 성과가 장기 운영 비용을 상쇄할 수 있는가?", lens),
		RaisedBy:    speakerID,
	}
	issue2 := domain.Issue{
		ID:          fmt.Sprintf("iss-%s-2", speakerID),
		Title:       "숨겨진 전환 비용과 신뢰 병목",
		Description: fmt.Sprintf("%s 입장에서 기존 조직이 감수해야 할 실패 비용과 거버넌스 요구는 무엇인가?", req.Speaker.Perspective.Stance),
		RaisedBy:    speakerID,
	}
	summary := fmt.Sprintf("[%s] %s — 근거 2건 및 핵심 쟁점 2건 제시", lens, subtopic)
	body := fmt.Sprintf(
		"저는 \"%s\"를 주제로 말씀드리겠습니다. %s 관점에서 제 핵심 입장은 분명합니다: %s. "+
			"첫째, %s. 둘째, %s. "+
			"따라서 이어지는 패널 토론에서는 '%s'와 '%s' 두 가지 쟁점을 정면으로 검증해야 합니다.",
		subtopic,
		lens,
		safeStance(req.Speaker),
		ev1.Summary,
		ev2.Summary,
		issue1.Title,
		issue2.Title,
	)
	return domain.SpeechTurn{
		Act:          domain.ActPresent,
		Summary:      summary,
		Body:         body,
		InnerThought: fmt.Sprintf("다른 연사들이 %s 관점의 리스크를 과소평가할 가능성이 크다 — 수치로 먼저 쐐기를 박자.", lens),
		Evidence:     []domain.Evidence{ev1, ev2},
		NewIssues:    []domain.Issue{issue1, issue2},
		IssueIDs:     []string{issue1.ID, issue2.ID},
		Artifact:     domain.ArtifactPresentationEvidence,
	}
}

var panelActs = []domain.SpeechAct{
	domain.ActClaim,
	domain.ActRebuttal,
	domain.ActEvidence,
	domain.ActQuestion,
	domain.ActSynthesis,
	domain.ActConcession,
}

func buildPanelTurn(req domain.TurnContext) domain.SpeechTurn {
	idx := len(req.RecentTurns)
	act := panelActs[idx%len(panelActs)]
	lens := safeLens(req.Speaker)

	var targetID string
	for i := len(req.RecentTurns) - 1; i >= 0; i-- {
		if req.RecentTurns[i].SpeakerID != "" && req.RecentTurns[i].SpeakerID != req.Speaker.ID {
			targetID = req.RecentTurns[i].SpeakerID
			break
		}
	}

	var issueIDs []string
	issueLabel := req.Topic
	if len(req.KnownIssues) > 0 {
		chosen := req.KnownIssues[idx%len(req.KnownIssues)]
		issueIDs = []string{chosen.ID}
		issueLabel = chosen.Title
	}

	var summary, body, thought string
	switch act {
	case domain.ActClaim:
		summary = fmt.Sprintf("[%s] 주장: %s의 핵심 전제 재정의", lens, issueLabel)
		body = fmt.Sprintf("%s 쟁점을 %s 관점에서 다시 보겠습니다. %s. 단순히 속도를 비교할 것이 아니라 실제로 어떤 조직이 그 비용을 감당하는지 따져야 합니다.", issueLabel, lens, safeStance(req.Speaker))
		thought = "상대방이 유리한 전제 위에서 프레임하지 못하도록 기준점을 먼저 옮겨 놓자."
	case domain.ActRebuttal:
		summary = fmt.Sprintf("[%s] 반박: %s의 전제 허점 지적", lens, issueLabel)
		body = fmt.Sprintf("%s의 논리는 이상적인 초기 조건만 가정하고 있습니다. %s 쟁점에서는 오히려 예외 상황과 장애 대응이 성패를 가릅니다. %s 관점에서 그 수치는 현실보다 과대평가되어 있습니다.", previousSpeaker, issueLabel, lens)
		thought = "저 수치에는 운영·유지보수 비용이 빠져 있다 — 반론 준비 중"
	case domain.ActEvidence:
		summary = fmt.Sprintf("[%s] 근거 제시: %s 현장 데이터 보강", lens, issueLabel)
		body = fmt.Sprintf("%s에 대해 구체적인 운영 근거를 덧붙이겠습니다. %s 분야의 실제 사례를 보면 초기 2주간의 생산성 이득보다 6개월 이후의 유지보수·통합 비용이 더 큰 격차를 만들어 냅니다.", issueLabel, req.Speaker.Perspective.Domain)
		thought = "추상적 논쟁으로 빠지지 않게 검증 가능한 시간축 데이터를 밀어 넣자."
	case domain.ActQuestion:
		summary = fmt.Sprintf("[%s] 질문: %s의 손익분기점 추궁", lens, issueLabel)
		body = fmt.Sprintf("%s께 직접 묻겠습니다. %s 쟁점에서 지금 말씀하신 전략이 실패할 때의 복구 비용은 누가 감당합니까? 어느 지점을 손익분기점으로 보시는지 분명히 해 주시죠.", previousSpeaker, issueLabel)
		thought = "답변이 모호하게 흘러가면 바로 후속 질문으로 책임 경계를 못 박자."
	case domain.ActSynthesis:
		summary = fmt.Sprintf("[%s] 종합: %s 상충 축의 조건부 합의안", lens, issueLabel)
		body = fmt.Sprintf("양측의 주장을 %s 관점으로 종합해 보면, %s는 전면 대체냐 유지냐의 문제가 아니라 적용 구간과 책임 경계의 문제로 수렴합니다.", lens, issueLabel)
		thought = "서로 다른 이야기를 하는 게 아니라 다른 리스크 구간을 보고 있다는 점을 짚자."
	case domain.ActConcession:
		summary = fmt.Sprintf("[%s] 일부 수용: %s의 타당성 인정 및 조건 제시", lens, issueLabel)
		body = fmt.Sprintf("방금 %s께서 지적하신 부분은 일정 수준 타당합니다. 다만 %s 쟁점이 실제로 풀리려면 %s 관점의 최소 검증 기준이 반드시 전제되어야 합니다.", previousSpeaker, issueLabel, lens)
		thought = "인정할 건 인정해야 다음 핵심 반론의 설득력이 높아진다."
	}

	return domain.SpeechTurn{
		Act:          act,
		Summary:      summary,
		Body:         body,
		InnerThought: thought,
		IssueIDs:     issueIDs,
		TargetID:     targetID,
		Artifact:     domain.ArtifactDebatePositions,
	}
}

func buildQATurn(req domain.TurnContext) domain.SpeechTurn {
	lens := safeLens(req.Speaker)
	topic := strings.TrimSpace(req.Topic)
	if topic == "" {
		topic = "포럼 핵심 쟁점"
	}
	summary := fmt.Sprintf("[%s] Q&A 종합 답변: %s 실행 프레임", lens, topic)
	body := fmt.Sprintf(
		"청중 질문에 담긴 현장 경험과 대안을 %s 관점에서 종합해 답변드리겠습니다. "+
			"\"%s\" 문제의 핵심은 단일 해법이 아니라, 단기 실험의 속도와 장기 운영의 신뢰를 단계적으로 분리해 관리하는 데 있습니다. "+
			"따라서 첫 단계에서는 되돌리기 쉬운 구간부터 검증하고, 핵심 위험 구간에는 명확한 감사·복구 기준을 두는 것이 가장 현실적인 선택입니다.",
		lens,
		topic,
	)
	return domain.SpeechTurn{
		Act:          domain.ActAnswer,
		Summary:      summary,
		Body:         body,
		InnerThought: "청중이 바로 가져다 쓸 수 있는 판단 기준으로 답변을 압축하자.",
		Artifact:     domain.ArtifactQAAnswers,
	}
}

func applyIntervention(turn *domain.SpeechTurn, req domain.TurnContext) {
	iv := req.Intervention
	content := strings.TrimSpace(iv.Content)
	switch iv.Kind {
	case domain.InterventionDirectRebuttal:
		turn.Act = domain.ActRebuttal
		opponentName := resolveOpponentName(iv)
		if opponentID, ok := payloadString(iv.Payload, "opponent_id"); ok {
			turn.TargetID = opponentID
		}
		if content != "" {
			turn.Summary = fmt.Sprintf("%s의 주장에 대한 직접 반박: %s", opponentName, content)
			turn.Body = fmt.Sprintf("%s의 앞선 주장에 대해 직접 반박하겠습니다. %s. %s", opponentName, content, turn.Body)
		} else {
			turn.Summary = fmt.Sprintf("%s의 주장에 대한 직접 반박", opponentName)
			turn.Body = fmt.Sprintf("%s의 앞선 주장에 대해 직접 반박하겠습니다. %s", opponentName, turn.Body)
		}
	case domain.InterventionInjectIssue:
		if content == "" {
			content = "추가 쟁점"
		}
		turn.Summary = fmt.Sprintf("[쟁점 주입] %s", content)
		turn.Body = fmt.Sprintf("[신규 쟁점 주입: %s] 이 쟁점을 최우선 검증 대상으로 다루겠습니다. %s", content, turn.Body)
		turn.NewIssues = append(turn.NewIssues, domain.Issue{
			ID:          fmt.Sprintf("iss-iv-%s", iv.ID),
			Title:       content,
			Description: "사회자/사용자 개입으로 주입된 핵심 쟁점",
			RaisedBy:    "user",
		})
	case domain.InterventionAdjustTone:
		turn.Summary = fmt.Sprintf("[어조 조정 %+d] %s", iv.ToneOffset, turn.Summary)
		turn.Body = fmt.Sprintf("[어조 조정(%+d): %s] %s", iv.ToneOffset, content, turn.Body)
	case domain.InterventionUserSpeech:
		turn.Summary = fmt.Sprintf("[사용자 발언 응답] %s", content)
		turn.Body = fmt.Sprintf("[사용자 발언에 대한 응답: \"%s\"] %s", content, turn.Body)
	}
}

func payloadString(payload map[string]any, key string) (string, bool) {
	if payload == nil {
		return "", false
	}
	v, ok := payload[key].(string)
	if !ok {
		return "", false
	}
	v = strings.TrimSpace(v)
	return v, v != ""
}

func resolveOpponentName(iv *domain.Intervention) string {
	if iv != nil {
		if name, ok := payloadString(iv.Payload, "opponent_name"); ok {
			short, _, _ := strings.Cut(name, " (")
			return short
		}
	}
	return "상대 연사"
}

// previousSpeaker는 드라이버가 이름을 모르는 상대를 부르는 말이다. 내부 ID를 문장에 넣지 않는다.
const previousSpeaker = "앞선 연사"

func estimateTokens(body string) int {
	return len([]rune(body))/2 + 20
}

func safeLens(p domain.Participant) string {
	if s := strings.TrimSpace(p.Perspective.Lens); s != "" {
		return s
	}
	return "균형 분석"
}

func safeStance(p domain.Participant) string {
	if s := strings.TrimSpace(p.Perspective.Stance); s != "" {
		return s
	}
	return "근거 중심으로 쟁점을 검토한다"
}
