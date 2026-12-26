package app

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
	"unicode/utf8"

	"ai-forum/internal/domain"
)

// reasonError is a failure the owner can act on, like a login that ran out.
type reasonError string

func (e reasonError) Error() string   { return "raw output of the program" }
func (e reasonError) Explain() string { return string(e) }

// busyError goes away by itself.
type busyError struct{ reasonError }

func (busyError) Passing() bool { return true }

// pcAIs plays the programs of a PC. Every answer is what the duty's schema asks for.
type pcAIs struct {
	mu       sync.Mutex
	apps     []LocalApp
	failing  map[string]string // app name -> reason
	held     bool
	badTable bool
	busy     int             // refuse this many answers first
	broken   domain.DutyKind // no answers from this kind of work on
	prompts  []domain.Prompt
}

func (p *pcAIs) Apps() []LocalApp { return p.apps }

func (p *pcAIs) Check(context.Context) {
	for i := range p.apps {
		app := &p.apps[i]
		app.Checking, app.Problem = false, p.failing[app.ID]
		app.Ready = app.Problem == ""
	}
}

func (p *pcAIs) Ask(ctx context.Context, appID string, prompt domain.Prompt) (domain.Completion, error) {
	p.mu.Lock()
	p.prompts = append(p.prompts, prompt)
	held, reason, badTable := p.held, p.failing[appID], p.badTable
	broken := p.broken != "" && string(prompt.Schema) == string(roommateScripts[p.broken].schema)
	busy := p.busy > 0
	if busy {
		p.busy--
	}
	p.mu.Unlock()
	if busy {
		return domain.Completion{}, busyError{"요청이 몰렸어요"}
	}
	if broken {
		reason = "답할 수 없어요"
	}
	if held {
		<-ctx.Done()
		return domain.Completion{}, ctx.Err()
	}
	if reason != "" {
		return domain.Completion{}, reasonError(reason)
	}
	answer := map[string]any{"gist": "한 줄", "body": "이유", "evidence": []string{}}
	switch string(prompt.Schema) {
	case string(roommateScripts[domain.DutyLead].schema):
		answer["discuss"] = true // these scenarios are about discussions
	case string(roommateScripts[domain.DutyRebut].schema), string(roommateScripts[domain.DutyReply].schema):
		answer["pass"] = true
	case string(roommateScripts[domain.DutyJob].schema):
		answer["files"] = []domain.File{{Name: "plan.md", Content: "# 계획"}}
	case string(roommateScripts[domain.DutyOrganize].schema):
		p.mu.Lock()
		p.badTable = false
		p.mu.Unlock()
		answer = pcTable(badTable)
	}
	raw, err := json.Marshal(answer)
	return domain.Completion{JSON: raw}, err
}

func pcTable(bad bool) map[string]any {
	option := func(id string, score int) map[string]any {
		scores := []map[string]any{{"criterion_id": "c1", "score": score, "reason": "이유"}, {"criterion_id": "c2", "score": score, "reason": "이유"}}
		return map[string]any{"id": id, "title": "안 " + id, "summary": "요약", "scores": scores}
	}
	options := []map[string]any{option("o1", 5), option("o2", 2)}
	if bad {
		options = options[:1]
	}
	plan := func(option string) map[string]any {
		return map[string]any{"option_id": option, "to": "a1", "title": "계획표", "done_when": "이틀치 일정이 있다"}
	}
	return map[string]any{
		"gist": "모인 의견", "caveats": []string{}, "options": options, "plans": []map[string]any{plan("o1"), plan("o2")},
		"criteria": []map[string]any{{"id": "c1", "name": "비용", "weight": 1}, {"id": "c2", "name": "시간", "weight": 1}},
	}
}

func Test_forum_014_local_ai(t *testing.T) {
	runFeature(t, "FORUM-014--local-ai.md", func(t *testing.T) steps {
		ctx, store, ais := context.Background(), newMemRoomStore(), &pcAIs{failing: map[string]string{}}
		var w *roomWorld
		open := func() {
			mates := LocalRoommates{AIs: ais, Now: time.Now}
			w = &roomWorld{t: t, ctx: ctx, store: store, now: time.Now(), roomID: ""}
			w.Rooms = NewRooms(store, nil, WithLocalRoommates(mates), WithRoomTimer(func(time.Duration) <-chan time.Time { return time.After(0) }))
			t.Cleanup(w.Close)
			if len(store.rooms) > 0 {
				w.roomID = store.rooms[0].ID
			}
		}
		open()
		install := func(names ...string) {
			for i, name := range names {
				ais.apps = append(ais.apps, LocalApp{ID: "pc-" + strconv.Itoa(i), Name: name, Ready: true})
			}
		}
		idOf := func(name string) string {
			for _, app := range ais.apps {
				if app.Name == name {
					return app.ID
				}
			}
			t.Fatalf("no app %q", name)
			return ""
		}
		var refused error
		working := func() int {
			return len(slices.DeleteFunc(slices.Clone(w.view().AIs), func(ai AIView) bool { return ai.State != AIWorking }))
		}
		count := func(what string, got int, want string) {
			if strconv.Itoa(got) != want {
				t.Fatalf("%s %d개, 기대 %s개", what, got, want)
			}
		}
		return steps{
			"PC에 {}와 {}가 준비되어 있다": func(a []string) { install(a...) },
			"PC에 {}만 준비되어 있다":     func(a []string) { install(a...) },
			"PC에 {}만 있고 방금 로그인했다": func(a []string) {
				ais.apps = []LocalApp{{ID: "pc-0", Name: a[0], Problem: "로그인이 만료됐어요"}}
			},
			"아직 확인하는 중이다": func([]string) {
				for i := range ais.apps {
					ais.apps[i].Checking = true
				}
			},
			"PC에 준비된 AI가 없다": func([]string) {
				ais.apps = []LocalApp{{ID: "pc-0", Name: "클로드"}}
				ais.failing["pc-0"] = "로그인이 만료됐어요"
			},
			"{}는 {} 때문에 답하지 못한다":   func(a []string) { ais.failing[idOf(a[0])] = a[1] },
			"첫 비교표는 규칙에 맞지 않는다":    func([]string) { ais.badTable = true },
			"AI들이 답을 붙들고 있다":       func([]string) { ais.held = true },
			"모두 일을 마친다":            func([]string) { w.Settle() },
			"처음 {}번은 요청이 몰려 거절된다":  func(a []string) { ais.busy, _ = strconv.Atoi(a[0]) },
			"추천안을 정리할 때부터 답하지 못한다": func([]string) { ais.broken = domain.DutyOrganize },
			"답할 수 없게 된다":           func([]string) { ais.broken = domain.DutyJob },
			"다시 답할 수 있다":           func([]string) { ais.broken, ais.prompts = "", nil },
			"{}가 다시 답할 수 있다":       func(a []string) { delete(ais.failing, idOf(a[0])) },
			"다시 시도한다":              func([]string) { w.act(domain.Post{Kind: domain.PostRetry, Ask: w.ask().Seq}) },
			"정리하는 AI는 의견의 본문 {}개를 받았다": func(a []string) {
				for _, p := range ais.prompts {
					if string(p.Schema) == string(roommateScripts[domain.DutyOrganize].schema) {
						count("본문", strings.Count(p.User, `"body":"이유"`), a[0])
						return
					}
				}
				t.Fatal("정리한 적이 없다")
			},
			"방에 {}가 답할 수 없는 이유 {}가 보인다": func(a []string) {
				if !slices.ContainsFunc(w.view().AIs, func(ai AIView) bool { return ai.App == idOf(a[0]) && ai.Problem == a[1] }) {
					t.Fatalf("이유가 보이지 않는다: %+v", w.view().AIs)
				}
			},
			"{}의 로그인이 {}": func(a []string) {
				for i := range ais.apps {
					if ais.apps[i].Name == a[0] {
						ais.apps[i].Problem = a[1]
					}
				}
			},
			"답하지 못한 이유는 없다": func([]string) { count("이유", len(w.ask().Troubles), "0") },
			"의견을 새로 묻지 않았다": func([]string) {
				for _, p := range ais.prompts {
					if string(p.Schema) == string(roommateScripts[domain.DutyOpinion].schema) {
						t.Fatal("모인 의견이 있는데 다시 물었다")
					}
				}
			},
			"요청은 {} 단계에서 사용자를 기다린다": func(a []string) {
				requireStage(t, w.ask(), a[0])
				if !w.ask().NeedsOwner() || working() != 0 {
					t.Fatalf("사용자를 기다리지 않는다: %+v", w.ask())
				}
			},
			"추천안을 고른다":         func([]string) { a := w.ask(); w.act(domain.Post{Kind: domain.PostChoose, Ask: a.Seq, Option: "o1"}) },
			"주인이 멈춘다":          func([]string) { w.act(domain.Post{Kind: domain.PostStop, Ask: w.ask().Seq}) },
			"첫 업무를 {} 다시 부탁한다": func(a []string) { w.act(domain.Post{Kind: domain.PostRedo, Ask: w.ask().Seq, Job: 1, Body: a[0]}) },
			"실행 중인 AI는 {}개다":   func(a []string) { count("실행", working(), a[0]) },
			"의견은 {}개다":         func(a []string) { count("의견", len(w.ask().Opinions), a[0]) },
			"요청은 {} 단계다":       func(a []string) { requireStage(t, w.ask(), a[0]) },
			"서버를 다시 켠다": func([]string) {
				w.Close()
				ais.held = false
				open()
				w.view()
			},
			"주인이 {}을 묻는다": func(a []string) {
				room, err := w.Begin(ctx, roomOwner, a[0], "")
				w.roomID, refused = room.ID, err
			},
			"요청은 거절되고 방은 {}개다": func(a []string) {
				if refused == nil {
					t.Fatal("거절되지 않았다")
				}
				count("방", len(store.rooms), a[0])
			},
			"방의 AI는 {}개이고 관점이 서로 다르다": func(a []string) {
				view := w.view()
				count("AI", len(view.AIs), a[0])
				if view.AIs[0].Lens == view.AIs[1].Lens || view.AIs[0].Name == view.AIs[1].Name {
					t.Fatalf("같은 AI가 둘이다: %+v", view.AIs)
				}
			},
			"답하지 못한 이유 {}가 {}개 남는다": func(a []string) {
				told := slices.DeleteFunc(slices.Clone(w.ask().Troubles), func(v domain.Voice) bool { return v.Gist != a[0] })
				count("이유", len(told), a[1])
			},
			"결과물 {}가 있다": func(a []string) {
				job := w.ask().Jobs[0]
				post, err := w.Post(ctx, roomOwner, w.roomID, job.Report)
				w.must(err)
				if !slices.Contains(job.Files, a[0]) || len(post.Files) != 1 || post.Files[0].Content == "" {
					t.Fatalf("결과물이 없다: %+v", job)
				}
			},
			"담당 AI는 지난 결과물 {}를 받았다": func(a []string) {
				last := ais.prompts[len(ais.prompts)-1].User
				if !strings.Contains(last, "지난번에 낸 파일") || !strings.Contains(last, a[0]) {
					t.Fatalf("지난 결과물을 받지 못했다: %s", last)
				}
			},
		}
	})
}

func requireStage(t *testing.T, a *domain.Ask, want string) {
	t.Helper()
	if string(a.Stage) != want {
		t.Fatalf("단계 %s, 기대 %s: %+v", a.Stage, want, a)
	}
}

// A program that fails must never leave its raw output in the room.
func Test_forum_014_raw_output_stays_in_the_server_log(t *testing.T) {
	for _, failure := range []error{errors.New("token sk-123"), reasonError("로그인이 만료됐어요")} {
		p := troubleOf("a1", domain.Duty{Kind: domain.DutyOpinion, Ask: 1}, failure)
		if strings.Contains(p.Gist, "sk-") || strings.Contains(p.Gist, "raw") || p.Gist == "" {
			t.Fatalf("원문이 방에 남았다: %q", p.Gist)
		}
	}
}

// Whatever the owner asks and however long a model talks, the rules of the room are met.
func Test_forum_014_room_is_named_after_the_first_sentence(t *testing.T) {
	for question, want := range map[string]string{
		"노트북을 골라 줘. 1.5kg 이하면 좋겠어.": "노트북을 골라 줘", "어디로 갈까? 부모님과 가": "어디로 갈까?",
		"1.5kg 이하 노트북": "1.5kg 이하 노트북", "제목\n본문": "제목", ". .": ".",
	} {
		if got := roomTitleFrom(question); got != want {
			t.Errorf("%q의 이름이 %q, 기대 %q", question, got, want)
		}
	}
}

func Test_forum_014_any_length_fits(t *testing.T) {
	for _, n := range []int{1, 39, 40, 41, 120, 121, 999, 1000} {
		text := strings.Repeat("가", n)
		rooms := NewRooms(newMemRoomStore(), nil, WithLocalRoommates(LocalRoommates{AIs: &pcAIs{held: true, apps: []LocalApp{{ID: "pc", Name: "코덱스", Ready: true}}}, Now: time.Now}))
		if _, err := rooms.Begin(t.Context(), roomOwner, text, ""); err != nil {
			t.Errorf("%d글자 질문: %v", n, err)
		}
		rooms.Close()
		if got := fitted(Submission{Gist: text}).Gist; utf8.RuneCountInString(got) > domain.GistMaxRunes {
			t.Errorf("%d글자 gist가 %d글자로 남았다", n, utf8.RuneCountInString(got))
		}
	}
}
