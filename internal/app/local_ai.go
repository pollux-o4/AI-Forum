package app

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"

	"ai-forum/internal/domain"
)

// LocalApp is an AI program installed on this PC.
type LocalApp struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Ready    bool   `json:"ready"`
	Problem  string `json:"problem,omitempty"`  // what the owner can do about it
	Login    string `json:"login,omitempty"`    // the command that signs in, when that is the problem
	Checking bool   `json:"checking,omitempty"` // whether it answers is being found out
}

// LocalAIs runs the programs of this PC (ADR-0029).
type LocalAIs interface {
	Apps() []LocalApp
	// Check finds out which apps answer, and returns when that is known.
	Check(ctx context.Context)
	// Ask never answers with another app than the one named.
	Ask(ctx context.Context, appID string, prompt domain.Prompt) (domain.Completion, error)
}

type trait struct{ name, lens string }

// traits keep two AIs from agreeing by habit, also when both are the same app.
var traits = []trait{
	{"꼼꼼한", "위험, 비용, 빠진 조건을 먼저 확인한다. 지금 확인할 수 있는 사실을 중요하게 본다."},
	{"과감한", "가장 크게 나아질 방법과 새로운 선택지를 먼저 찾는다. 망설여서 잃는 것도 따진다."},
	{"현실적인", "당장 할 수 있는지, 시간과 수고가 얼마나 드는지를 먼저 본다. 단순한 방법을 좋아한다."},
}

// LocalRoommates seats the AIs of this PC in rooms and answers for them.
type LocalRoommates struct {
	AIs LocalAIs
	Now func() time.Time
}

var _ RoomPlayer = LocalRoommates{}

// crewWait bounds how long a first question waits for the check of a server that has just started.
const crewWait = 15 * time.Second

// Crew is who a new question is asked: every app that answers, or one app twice when it is alone.
func (p LocalRoommates) Crew(ctx context.Context) []domain.RoomAI {
	apps := p.AIs.Apps()
	unknown := slices.ContainsFunc(apps, func(app LocalApp) bool { return app.Checking })
	// Before saying that nobody can answer, look again: the owner may have just signed in.
	if unknown || !slices.ContainsFunc(apps, func(app LocalApp) bool { return app.Ready }) {
		waited, cancel := context.WithTimeout(ctx, crewWait)
		defer cancel()
		p.AIs.Check(waited)
	}
	var crew []domain.RoomAI
	for _, app := range p.AIs.Apps() {
		if app.Ready {
			crew = append(crew, p.mate(app, len(crew)))
		}
	}
	if len(crew) == 1 {
		alone, _ := p.app(crew[0].App)
		crew = append(crew, p.mate(alone, 1))
	}
	return crew
}

// Host is the AI that comes into a room where nobody can answer at once.
func (p LocalRoommates) Host(seated []domain.RoomAI) (domain.RoomAI, bool) {
	for _, app := range p.AIs.Apps() {
		if app.Ready {
			return p.Join(app.ID, seated)
		}
	}
	return domain.RoomAI{}, false
}

// Join prepares one more AI for a room that already has seated AIs.
func (p LocalRoommates) Join(appID string, seated []domain.RoomAI) (domain.RoomAI, bool) {
	app, ok := p.app(appID)
	if !ok {
		return domain.RoomAI{}, false
	}
	taken := map[string]bool{}
	for _, ai := range seated {
		taken[ai.Name] = true
	}
	for i := range domain.MaxRoomAIs + 1 {
		mate := p.mate(app, i)
		if i >= len(traits) {
			mate.Name = fmt.Sprintf("%s %d", mate.Name, i/len(traits)+1)
		}
		if !taken[mate.Name] {
			return mate, true
		}
	}
	return domain.RoomAI{}, false
}

func (LocalRoommates) mate(app LocalApp, i int) domain.RoomAI {
	t := traits[i%len(traits)]
	return domain.RoomAI{Name: t.name + " " + app.Name, App: app.ID, Lens: t.lens}
}

func (p LocalRoommates) app(id string) (LocalApp, bool) {
	for _, app := range p.AIs.Apps() {
		if app.ID == id {
			return app, true
		}
	}
	return LocalApp{}, false
}

// Problem says why the app cannot answer now; empty when it can, or when it is none of this PC's.
func (p LocalRoommates) Problem(appID string) string {
	app, _ := p.app(appID)
	return app.Problem
}

// Plays implements RoomPlayer.
func (p LocalRoommates) Plays(appID string) bool {
	_, ok := p.app(appID)
	return ok
}

// Play implements RoomPlayer.
func (p LocalRoommates) Play(ctx context.Context, turn RoomTurn) (Submission, error) {
	task := turn.Briefing.Todo[0]
	script, ok := roommateScripts[task.Do]
	if !ok {
		return Submission{}, fmt.Errorf("no script for duty %q", task.Do)
	}
	done, err := p.AIs.Ask(ctx, turn.AI.App, domain.Prompt{
		System: fmt.Sprintf("%s\n\n당신의 이름: %s. 관점: %s\n오늘은 %s이다.\n\n%s",
			roommateRules, turn.AI.Name, turn.AI.Lens, p.Now().Format("2006년 1월 2일"), script.task),
		User:   roommateMaterial(turn),
		Schema: script.schema, Offline: script.offline,
	})
	if err != nil {
		return Submission{}, err
	}
	var said struct {
		Submission
		Plans []struct {
			Option string `json:"option_id"`
			domain.JobPlan
		} `json:"plans"`
		domain.DecisionDraft
	}
	if err := json.Unmarshal(done.JSON, &said); err != nil {
		return Submission{}, fmt.Errorf("read answer: %w", err)
	}
	answer := said.Submission
	if task.Do == domain.DutyOrganize {
		answer.Brief = &domain.Brief{DecisionDraft: said.DecisionDraft, Jobs: map[string][]domain.JobPlan{}}
		for _, plan := range said.Plans {
			answer.Brief.Jobs[plan.Option] = append(answer.Brief.Jobs[plan.Option], plan.JobPlan)
		}
	}
	return fitted(answer), nil
}

// fitted shortens what a model wrote too long: losing a few words is better than asking again.
func fitted(s Submission) Submission {
	s.Gist = clip(s.Gist, domain.GistMaxRunes)
	s.Body = clip(s.Body, domain.PostBodyMaxRunes)
	s.Evidence = s.Evidence[:min(len(s.Evidence), domain.MaxEvidence)]
	for i := range s.Jobs {
		s.Jobs[i].Title = clip(s.Jobs[i].Title, domain.GistMaxRunes)
		s.Jobs[i].DoneWhen = clip(s.Jobs[i].DoneWhen, domain.GistMaxRunes)
	}
	if s.Brief != nil {
		for _, plans := range s.Brief.Jobs {
			for i := range plans {
				plans[i].Title = clip(plans[i].Title, domain.GistMaxRunes)
				plans[i].DoneWhen = clip(plans[i].DoneWhen, domain.GistMaxRunes)
			}
		}
	}
	return s
}

func roommateMaterial(turn RoomTurn) string {
	parts := []string{quoted("할 일과 지금까지의 의논", encode(turn.Briefing))}
	if len(turn.Before) > 0 {
		parts = append(parts, quoted("이 방에서 나눈 대화", encode(turn.Before)))
	}
	if len(turn.Said) > 0 {
		parts = append(parts, quoted("의논의 본문", encode(turn.Said)))
	}
	if len(turn.Files) > 0 {
		parts = append(parts, quoted("지난번에 낸 파일", encode(turn.Files)))
	}
	if turn.Refused != "" {
		parts = append(parts, "직전 답은 쓸 수 없었다. 고칠 점: "+turn.Refused)
	}
	return strings.Join(parts, "\n")
}

// clip shortens text to at most limit characters, and says so with the last one.
func clip(text string, limit int) string {
	runes := []rune(strings.TrimSpace(text))
	if len(runes) <= limit {
		return string(runes)
	}
	return strings.TrimSpace(string(runes[:limit-1])) + "…"
}
