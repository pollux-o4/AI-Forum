package app

import (
	"context"
	"encoding/json"
	"fmt"
	"hash/fnv"
	"strings"

	"ai-forum/internal/domain"
)

const (
	speechTokens = 4000
	// 사용자가 쓴 글이 섞여 들어오는 곳이다. 여기서 자르면 어느 길로 들어온 긴 글도 비용을 키우지 못한다.
	maxPersonaRunes  = 200
	maxMaterialRunes = 12000
)

// HostedDriver writes speeches with the service's models (ADR-0015).
type HostedDriver struct {
	Models domain.Completer
	Meter  CallMeter
}

// GenerateTurn implements domain.AgentDriver.
func (d HostedDriver) GenerateTurn(ctx context.Context, req domain.TurnContext) (domain.SpeechTurn, error) {
	material, err := json.Marshal(req)
	if err != nil {
		return domain.SpeechTurn{}, err
	}
	allowed, err := d.Meter.CountCall(ctx, req.SessionID, maxHostedCalls)
	if err != nil {
		return domain.SpeechTurn{}, err
	}
	if !allowed {
		return domain.SpeechTurn{}, ErrForumFull
	}
	p := req.Speaker
	done, err := d.Models.Complete(ctx, domain.Prompt{
		Engine: req.Engine,
		Seat:   seatNumber(p.ID),
		System: speechRules + "\n\n" + stageTask(req.Phase.Stage),
		User: quoted("맡은 연사", fmt.Sprintf("%s, 관점: %s, 입장: %s",
			truncateChars(p.Name, maxPersonaRunes), truncateChars(p.Perspective.Lens, maxPersonaRunes), truncateChars(p.Perspective.Stance, maxPersonaRunes))) +
			"\n" + quoted("지금까지의 토론과 요청", truncateChars(string(material), maxMaterialRunes)),
		Schema:    speechSchema,
		MaxTokens: speechTokens,
	})
	if err != nil {
		return domain.SpeechTurn{}, unavailable(err)
	}
	var said struct {
		domain.SpeechTurn
		Evidence []string `json:"evidence"`
		Issues   []string `json:"issues"`
	}
	if err := json.Unmarshal(done.JSON, &said); err != nil {
		return domain.SpeechTurn{}, fmt.Errorf("read speech: %w", err)
	}
	turn := said.SpeechTurn
	turn.SpeakerID, turn.TokenCount = p.ID, done.Tokens
	turn.Evidence, turn.NewIssues = nil, nil
	for i, text := range said.Evidence {
		turn.Evidence = append(turn.Evidence, domain.Evidence{ID: randomID(fmt.Sprintf("ev-%d", i)), Summary: text})
	}
	for i, title := range said.Issues {
		turn.NewIssues = append(turn.NewIssues, domain.Issue{ID: randomID(fmt.Sprintf("iss-%d", i)), Title: title, RaisedBy: p.ID})
	}
	if strings.TrimSpace(turn.Body) == "" {
		return domain.SpeechTurn{}, fmt.Errorf("speaker %s said nothing", p.ID)
	}
	return turn, nil
}

func seatNumber(id string) int {
	h := fnv.New32a()
	_, _ = h.Write([]byte(id))
	return int(h.Sum32() >> 1)
}

func stageTask(stage domain.Stage) string {
	switch stage {
	case domain.StageKeynote:
		return "지금은 개회다. 무엇을 결정해야 하는지와 부딪히는 가치를 정리한다. act는 frame이다."
	case domain.StagePresentation:
		return "지금은 발표다. 자기 관점의 안을 내고 근거와 따져 볼 쟁점을 각각 1~2개 적는다. act는 present다."
	case domain.StageQA:
		return "지금은 질의응답이다. 요청에 담긴 질문에 바로 답하고, 얻는 것과 잃는 것을 함께 말한다. act는 answer다."
	default:
		return "지금은 패널 토의다. 앞선 발언의 약한 고리를 짚거나 조건을 붙여 받아들인다."
	}
}
