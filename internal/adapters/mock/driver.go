package mock

import (
	"context"
	"fmt"
	"strings"
	"unicode/utf8"

	"ai-forum/internal/domain"
)

// Driver speaks a scripted forum in everyday Korean without calling any model. It is the first thing
// a visitor reads, so it states no figures and says what the speaker cares about (ADR-0015).
type Driver struct{}

// NewDriver constructs a scripted AgentDriver without artificial latency.
func NewDriver() *Driver { return &Driver{} }

// GenerateTurn implements domain.AgentDriver.
func (d *Driver) GenerateTurn(ctx context.Context, req domain.TurnContext) (domain.SpeechTurn, error) {
	if err := ctx.Err(); err != nil {
		return domain.SpeechTurn{}, err
	}
	build, ok := scripts[req.Phase.Stage]
	if !ok {
		build = panelTurn
	}
	turn := build(req)
	if iv := req.Intervention; iv != nil {
		answerIntervention(&turn, iv)
	}
	turn.SpeakerID = req.Speaker.ID
	turn.TokenCount = utf8.RuneCountInString(turn.Body)/2 + 20
	return turn, nil
}

var scripts = map[domain.Stage]func(domain.TurnContext) domain.SpeechTurn{
	domain.StageKeynote:      keynoteTurn,
	domain.StagePresentation: presentationTurn,
	domain.StagePanel:        panelTurn,
	domain.StageQA:           answerTurn,
}

func keynoteTurn(req domain.TurnContext) domain.SpeechTurn {
	return domain.SpeechTurn{
		Act:     domain.ActFrame,
		Summary: "무엇을 정해야 하는지부터 맞춰 봅니다",
		Body: fmt.Sprintf("오늘 함께 정할 것은 “%s”입니다. 무엇을 얻고 무엇을 내려놓는지 차례로 들어 보고, 마지막에 추천안을 정리하겠습니다.",
			orElse(req.Topic, "오늘의 고민")),
		InnerThought: "결론을 서두르지 말고, 서로 무엇을 아끼는지부터 듣자.",
		Artifact:     domain.ArtifactDiscussionFrame,
	}
}

func presentationTurn(req domain.TurnContext) domain.SpeechTurn {
	id, lens, stance := req.Speaker.ID, lensOf(req.Speaker), stanceOf(req.Speaker)
	subject := orElse(req.Speaker.Subtopic, req.Topic)
	own := ownPart(id)
	first, second := findings[own], findings[(own+1)%len(findings)]
	evidence := []domain.Evidence{
		{ID: "ev-" + id + "-1", Summary: first.evidence, SourceRef: "예시 대본"},
		{ID: "ev-" + id + "-2", Summary: second.evidence, SourceRef: "예시 대본"},
	}
	issues := []domain.Issue{
		{ID: "iss-" + id + "-1", Title: subject, Description: fmt.Sprintf("%s 쪽에서 가장 먼저 확인할 점입니다.", lens), RaisedBy: id},
		{ID: "iss-" + id + "-2", Title: first.issue, Description: first.why, RaisedBy: id},
	}
	return domain.SpeechTurn{
		Act:     domain.ActPresent,
		Summary: stance,
		Body: fmt.Sprintf("저는 %s 쪽에서 봤습니다. “%s.” 이게 제 생각입니다. %s. 그래서 “%s”부터 함께 확인하면 좋겠습니다.",
			lens, stance, evidence[0].Summary, issues[0].Title),
		InnerThought: "다른 분들은 이 점을 가볍게 볼지도 모른다. 먼저 짚어 두자.",
		Evidence:     evidence,
		NewIssues:    issues,
		IssueIDs:     []string{issues[0].ID, issues[1].ID},
		Artifact:     domain.ArtifactPresentationEvidence,
	}
}

// findings are what a presenter brings; neighbours in the list never say the same thing.
var findings = []struct{ evidence, issue, why string }{
	{"비슷한 고민을 한 사람들은 작게 먼저 해 본 것을 다행으로 여겼습니다", "작게 먼저 해 볼 방법", "큰 결정을 하기 전에 며칠이라도 겪어 볼 길을 찾습니다."},
	{"시작할 때보다 반년 뒤에 느끼는 차이가 더 크다고들 합니다", "반년 뒤의 내 모습", "익숙해진 다음에도 만족할지 그려 봅니다."},
	{"돌아올 길을 정해 둔 사람은 결과가 나빠도 덜 후회했습니다", "잘 안됐을 때 돌아올 길", "마음을 바꿔도 괜찮은 때가 언제까지인지 따져 봅니다."},
	{"가까운 사람과 먼저 이야기한 경우에 다툼이 적었습니다", "함께 겪을 사람의 마음", "이 결정으로 하루가 달라질 사람이 누구인지 살핍니다."},
}

// ownPart spreads speakers over the findings by their id, so the same speaker always brings the same one.
func ownPart(id string) int {
	sum := 0
	for _, r := range id {
		sum += int(r)
	}
	return sum % len(findings)
}

// line is one kind of panel remark; the list is the order of a round, answering the presentations first. "{쟁점}", "{관점}" and "{입장}" are filled in for the speaker.
type line struct {
	act                    domain.SpeechAct
	summary, body, thought string
}

var panelLines = []line{
	{domain.ActRebuttal, "잘 풀릴 때만 생각한 이야기입니다", "방금 말씀은 일이 잘 풀릴 때의 이야기 같습니다. {관점} 쪽에서 보면 “{쟁점}”에서 예상 못 한 일이 생겼을 때가 더 걱정입니다.", "빠뜨린 부분이 있다. 지금 짚어야 한다."},
	{domain.ActQuestion, "잘 안되면 어떻게 하나요?", "하나만 여쭤볼게요. “{쟁점}”에서 생각대로 되지 않으면 언제, 어떻게 멈추실 건가요? 그 답이 있으면 저도 마음이 놓이겠습니다.", "멈출 때를 정해 두지 않으면 끌려가게 된다."},
	{domain.ActEvidence, "겪어 본 사람들의 이야기를 보탭니다", "“{쟁점}”, 이건 겪어 본 사람들의 이야기가 도움이 됩니다. 처음에는 좋은 점만 보이다가, 익숙해진 뒤에야 진짜 불편을 알게 됐다고들 합니다.", "추측보다 겪은 이야기가 낫다."},
	{domain.ActConcession, "그 말씀은 맞습니다. 다만 조건이 있습니다", "그 말씀은 맞습니다. 다만 {관점} 쪽에서 최소한 이것만은 지키자는 선을 먼저 정해 두면 좋겠습니다.", "받아들일 것은 받아들여야 다음 말도 들린다."},
	{domain.ActClaim, "{쟁점}, 이렇게 봅니다", "“{쟁점}” 이야기를 해 볼게요. 제 생각은 “{입장}”입니다. 남들의 답보다 지금 내 사정에 맞는지가 먼저입니다.", "기준을 먼저 세워야 이야기가 흩어지지 않는다."},
	{domain.ActSynthesis, "둘 중 하나가 아니라 순서의 문제입니다", "이야기를 모아 보면 하느냐 마느냐보다 순서가 중요해 보입니다. “{쟁점}”부터 작게 확인하고, 괜찮으면 넓혀 가면 됩니다.", "서로 다른 말을 하는 것 같아도 걱정하는 지점은 같다."},
}

func panelTurn(req domain.TurnContext) domain.SpeechTurn {
	at := nextLine(req.RecentTurns)
	said := panelLines[at]
	turn := domain.SpeechTurn{Act: said.act, InnerThought: said.thought, Artifact: domain.ArtifactDebatePositions}
	for i := len(req.RecentTurns) - 1; i >= 0 && turn.TargetID == ""; i-- {
		if id := req.RecentTurns[i].SpeakerID; id != req.Speaker.ID {
			turn.TargetID = id
		}
	}
	about := orElse(req.Topic, "오늘의 고민")
	if len(req.KnownIssues) > 0 {
		issue := req.KnownIssues[at%len(req.KnownIssues)]
		turn.IssueIDs, about = []string{issue.ID}, issue.Title
	}
	fill := strings.NewReplacer("{쟁점}", about, "{관점}", lensOf(req.Speaker), "{입장}", stanceOf(req.Speaker))
	turn.Summary, turn.Body = fill.Replace(said.summary), fill.Replace(said.body)
	return turn
}

// nextLine continues from the last remark on stage. The recent turns are a window of fixed size, so
// counting them would repeat one line forever.
func nextLine(recent []domain.SpeechTurn) int {
	for i := len(recent) - 1; i >= 0; i-- {
		for at, said := range panelLines {
			if said.act == recent[i].Act {
				return (at + 1) % len(panelLines)
			}
		}
	}
	return 0
}

func answerTurn(req domain.TurnContext) domain.SpeechTurn {
	return domain.SpeechTurn{
		Act:     domain.ActAnswer,
		Summary: "되돌리기 쉬운 것부터 해 보세요",
		Body: fmt.Sprintf("좋은 질문입니다. %s 쪽에서 답하자면, 한 번에 다 정하지 않아도 됩니다. 되돌리기 쉬운 것부터 해 보고, 되돌리기 어려운 것은 기준을 정한 뒤에 결정하세요. 처음에 정한 기준을 지키는지만 봐도 후회가 줄어듭니다.",
			lensOf(req.Speaker)),
		InnerThought: "바로 따라 할 수 있는 답이어야 한다.",
		Artifact:     domain.ArtifactQAAnswers,
	}
}

// answerIntervention makes the speech respond to what the user just asked for.
func answerIntervention(turn *domain.SpeechTurn, iv *domain.Intervention) {
	content := strings.TrimSpace(iv.Content)
	lead := func(sentence string) { turn.Body = sentence + " " + turn.Body }
	switch iv.Kind {
	case domain.InterventionDirectRebuttal:
		turn.Act = domain.ActRebuttal
		turn.Summary = strings.TrimSpace(opponentOf(iv) + "님의 말에 다르게 생각합니다. " + content)
		if id := payload(iv, "opponent_id"); id != "" {
			turn.TargetID = id
		}
		lead(turn.Summary)
	case domain.InterventionInjectIssue:
		title := orElse(content, "새 쟁점")
		turn.Summary = title
		turn.NewIssues = append(turn.NewIssues, domain.Issue{ID: "iss-iv-" + iv.ID, Title: title, Description: "지켜보던 분이 던진 쟁점입니다.", RaisedBy: "user"})
		lead("방금 나온 “" + title + "” 이야기부터 하겠습니다.")
	case domain.InterventionAdjustTone:
		if iv.ToneOffset > 0 {
			lead("조금 더 솔직하게 말하겠습니다.")
		} else {
			lead("차분하게 다시 짚어 보겠습니다.")
		}
	case domain.InterventionUserSpeech:
		lead("“" + content + "”라고 하셨지요. 그 말씀에 답해 보겠습니다.")
	}
}

func payload(iv *domain.Intervention, key string) string {
	text, _ := iv.Payload[key].(string)
	return strings.TrimSpace(text)
}

// opponentOf names the opponent without the role in brackets, and never by an internal id.
func opponentOf(iv *domain.Intervention) string {
	name, _, _ := strings.Cut(payload(iv, "opponent_name"), " (")
	return orElse(name, "앞선 연사")
}

func lensOf(p domain.Participant) string {
	return orElse(p.Perspective.Lens, "균형")
}

func stanceOf(p domain.Participant) string {
	return orElse(strings.TrimRight(p.Perspective.Stance, ". "), "양쪽의 근거를 나란히 놓고 봐야 합니다")
}

func orElse(text, fallback string) string {
	if text = strings.TrimSpace(text); text != "" {
		return text
	}
	return fallback
}
