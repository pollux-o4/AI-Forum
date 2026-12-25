package app_test

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"ai-forum/internal/adapters/sqlite"
	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

type blockingDriver struct {
	once    sync.Once
	started chan struct{}
	release chan struct{}
}

func newBlockingDriver() *blockingDriver {
	return &blockingDriver{
		started: make(chan struct{}),
		release: make(chan struct{}),
	}
}

func (d *blockingDriver) GenerateTurn(ctx context.Context, req domain.TurnContext) (domain.SpeechTurn, error) {
	d.once.Do(func() { close(d.started) })
	select {
	case <-d.release:
	case <-ctx.Done():
		return domain.SpeechTurn{}, ctx.Err()
	}
	return domain.SpeechTurn{
		SpeakerID: req.Speaker.ID,
		Act:       domain.ActPresent,
		Summary:   "요약",
		Body:      "발언 내용",
	}, nil
}

// 검증: FORUM-010, DATA-004. 로비 목록 정렬·삭제·권한·발언 중 삭제를 실제 sqlite로 확인한다.
func TestForum010Lobby(t *testing.T) {
	app.RunFeature(t, "FORUM-010--lobby.md", func(t *testing.T) app.Steps {
		ctx := context.Background()
		store, err := sqlite.Open(filepath.Join(t.TempDir(), "forum.db"))
		must(t, err)
		t.Cleanup(func() { _ = store.Close() })

		now := time.Now().UTC().Add(time.Minute)
		tick := func() time.Time {
			now = now.Add(time.Minute)
			return now
		}

		driver := newBlockingDriver()
		orch := app.NewOrchestrator(store, driver, nil, nil, app.WithPace(0))
		rooms := app.NewRooms(store, nil, app.WithRoomClock(tick))
		lobby := app.NewLobby(orch, rooms)

		accounts := app.NewAccounts(store, nil)
		ownerAcct, _, err := accounts.Open(ctx)
		must(t, err)
		otherAcct, _, err := accounts.Open(ctx)
		must(t, err)
		owner := ownerAcct.ID
		other := otherAcct.ID
		forumsByTitle := map[string]string{}
		roomsByTitle := map[string]string{}
		keysByAI := map[string]string{}
		var lastErr error
		stepped := make(chan error, 1)

		createForum := func(title string, mode domain.ControlMode) string {
			snap, err := orch.CreateSession(ctx, app.CreateSessionInput{
				OwnerID:     owner,
				Topic:       title,
				ControlMode: mode,
				Participants: []domain.Participant{
					{ID: "p1", Name: "찬성", Role: domain.RolePresenter, Perspective: domain.Perspective{Domain: "경제", Lens: "성장", Stance: "지지"}},
					{ID: "p2", Name: "반대", Role: domain.RolePresenter, Perspective: domain.Perspective{Domain: "위험", Lens: "안정", Stance: "신중"}},
				},
			})
			must(t, err)
			forumsByTitle[title] = snap.Session.ID
			return snap.Session.ID
		}

		createRoom := func(title string) string {
			room, err := rooms.Create(ctx, owner, title)
			must(t, err)
			roomsByTitle[title] = room.ID
			return room.ID
		}

		addAI := func(roomTitle, aiName string) app.AISeat {
			roomID, ok := roomsByTitle[roomTitle]
			if !ok {
				roomID = createRoom(roomTitle)
			}
			seat, err := rooms.AddAI(ctx, owner, roomID, aiName, "")
			must(t, err)
			keysByAI[aiName] = seat.Key
			return seat
		}

		listTitles := func() []string {
			spaces, err := lobby.Spaces(ctx, owner)
			must(t, err)
			out := make([]string, len(spaces))
			for i, s := range spaces {
				out[i] = s.Title
			}
			return out
		}

		del := func(a []string) {
			if id, ok := roomsByTitle[a[0]]; ok {
				must(t, rooms.Delete(ctx, owner, id))
				return
			}
			if id, ok := forumsByTitle[a[0]]; ok {
				must(t, orch.Delete(ctx, id))
				return
			}
			t.Fatalf("지울 대상을 찾을 수 없다: %s", a[0])
		}

		return app.Steps{
			"포럼 {}가 있다": func(a []string) {
				createForum(a[0], domain.ModeAuto)
			},
			"방 {}이 있다": func(a []string) {
				createRoom(a[0])
			},
			"방 {}이 내 선택을 기다린다": func(a []string) {
				roomID := createRoom(a[0])
				s1 := addAI(a[0], "하나")
				s2 := addAI(a[0], "둘")
				_, err := rooms.Act(ctx, owner, roomID, domain.Post{Kind: domain.PostAsk, Body: "어디로 갈까?"})
				must(t, err)
				for _, s := range []app.AISeat{s1, s2} {
					b, err := rooms.Check(ctx, s.Key)
					must(t, err)
					_, err = rooms.Submit(ctx, s.Key, app.Submission{Duty: b.Todo[0].ID, Gist: "의견"})
					must(t, err)
				}
				for _, s := range []app.AISeat{s1, s2} {
					b, err := rooms.Check(ctx, s.Key)
					must(t, err)
					_, err = rooms.Submit(ctx, s.Key, app.Submission{Duty: b.Todo[0].ID, Gist: "반박", Pass: true})
					must(t, err)
				}
				var org app.AISeat
				var todo domain.Task
				for _, s := range []app.AISeat{s1, s2} {
					b, err := rooms.Check(ctx, s.Key)
					must(t, err)
					if len(b.Todo) > 0 {
						org, todo = s, b.Todo[0]
						break
					}
				}
				brief := &domain.Brief{
					DecisionDraft: domain.DecisionDraft{
						Criteria: []domain.Criterion{
							{ID: "c1", Name: "비용", Weight: 1},
							{ID: "c2", Name: "시간", Weight: 1},
						},
						Options: []domain.Option{
							{ID: "o1", Title: "제주", Summary: "가까움", Scores: []domain.OptionScore{{CriterionID: "c1", Score: 4, Reason: "이유"}, {CriterionID: "c2", Score: 4, Reason: "이유"}}},
							{ID: "o2", Title: "부산", Summary: "기차", Scores: []domain.OptionScore{{CriterionID: "c1", Score: 3, Reason: "이유"}, {CriterionID: "c2", Score: 3, Reason: "이유"}}},
						},
					},
					Jobs: map[string][]domain.JobPlan{
						"o1": {{To: s1.AI.ID, Title: "예약", DoneWhen: "확정 메일"}},
						"o2": {{To: s2.AI.ID, Title: "표 예매", DoneWhen: "예매 번호"}},
					},
				}
				_, err = rooms.Submit(ctx, org.Key, app.Submission{Duty: todo.ID, Brief: brief})
				must(t, err)
			},
			"방 {}에 AI {}이 있다": func(a []string) {
				addAI(a[0], a[1])
			},
			"포럼 {}가 발언을 만드는 중이다": func(a []string) {
				// 지우기가 취소해 주지 않는 수동 진행이 더 까다로운 경우다.
				id := createForum(a[0], domain.ModeManualIntervention)
				_, err := orch.StartSession(ctx, id)
				must(t, err)
				go func() {
					_, err := orch.StepNext(ctx, id)
					stepped <- err
				}()
				select {
				case <-driver.started:
				case <-time.After(5 * time.Second):
					t.Fatal("발언 생성이 시작되지 않았다")
				}
			},
			"{}를 지운다": del,
			"만들던 발언이 끝난다": func([]string) {
				close(driver.release)
				if err := <-stepped; err == nil {
					t.Fatal("지운 포럼에 발언이 이어졌다")
				}
			},
			"다른 사람이 {}을 지우려 한다": func(a []string) {
				id := roomsByTitle[a[0]]
				lastErr = rooms.Delete(ctx, other, id)
			},
			"거절된다": func([]string) {
				if !errors.Is(lastErr, domain.ErrNotFound) {
					t.Fatalf("want ErrNotFound, got %v", lastErr)
				}
			},
			"목록은 {} 순서다": func(a []string) {
				want := strings.Split(a[0], ", ")
				got := listTitles()
				if len(got) != len(want) {
					t.Fatalf("want %v, got %v", want, got)
				}
				for i := range want {
					if got[i] != want[i] {
						t.Fatalf("want %v, got %v", want, got)
					}
				}
			},
			"목록이 비어 있다": func([]string) {
				if got := listTitles(); len(got) != 0 {
					t.Fatalf("want empty lobby, got %v", got)
				}
			},
			"{}은 내 차례다": func(a []string) {
				spaces, err := lobby.Spaces(ctx, owner)
				must(t, err)
				for _, s := range spaces {
					if s.Title == a[0] {
						if s.Yours < 1 {
							t.Fatalf("%s의 yours가 0이다", a[0])
						}
						return
					}
				}
				t.Fatalf("목록에 %s이 없다", a[0])
			},
			"{}의 열쇠로 들어갈 수 없다": func(a []string) {
				key := keysByAI[a[0]]
				if _, err := rooms.Check(ctx, key); !errors.Is(err, domain.ErrNotFound) {
					t.Fatalf("want ErrNotFound for deleted AI key, got %v", err)
				}
			},
		}
	})
}
