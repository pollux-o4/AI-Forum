package app

import (
	"errors"
	"testing"

	"ai-forum/internal/domain"
)

// 검증: FORUM-015.

func companionSteps(t *testing.T) steps {
	w := newRoomWorld(t)
	rooms := map[string]string{} // title -> room id
	var id, key, old string
	var received Work
	look := func() Work {
		work, err := w.Check(w.ctx, key, Look{})
		w.must(err)
		return work
	}
	in := func(title string) string {
		if rooms[title] == "" {
			room, err := w.Create(w.ctx, roomOwner, title)
			w.must(err)
			rooms[title] = room.ID
		}
		return rooms[title]
	}
	bring := func(title string) {
		_, err := w.Bring(w.ctx, roomOwner, in(title), id)
		w.must(err)
	}
	ask := func(title, text string) {
		_, err := w.Act(w.ctx, roomOwner, in(title), domain.Post{Kind: domain.PostAsk, Body: text})
		w.must(err)
	}
	viewOf := func(title string) RoomView {
		view, err := w.View(w.ctx, roomOwner, in(title))
		w.must(err)
		return view
	}
	return steps{
		"{}을 한 번 연결했다": func(a []string) {
			made, err := w.Connect(w.ctx, roomOwner, a[0], "")
			w.must(err)
			id, key = made.AI.ID, made.Key
		},
		"{} 방에 {}을 부르고 {}라고 맡긴다": func(a []string) { bring(a[0]); ask(a[0], a[2]) },
		"{} 방과 {} 방에 {}이 있다":     func(a []string) { bring(a[0]); bring(a[1]) },
		"{}은 {} 방의 {}를 받는다": func(a []string) {
			work := look()
			if work.Room == nil || work.Room.Title != a[1] || work.Todo[0].UserSays != a[2] {
				t.Fatalf("받은 일: %+v %+v", work.Room, work.Todo)
			}
		},
		"{}이 {} 방의 일을 끝낸다": func(a []string) {
			for range 2 { // 두 방의 일을 모두 받아 둔 채 하나만 낸다
				if work := look(); work.Room.Title == a[1] {
					_, err := w.Submit(w.ctx, key, Submission{Duty: work.Todo[0].ID, Gist: "끝"})
					w.must(err)
				}
			}
		},
		"{} 방의 일은 끝났다":   func(a []string) { expect(t, "stage", viewOf(a[0]).Asks[0].Stage, domain.AskClosed) },
		"{} 방의 일은 남아 있다": func(a []string) { expect(t, "stage", viewOf(a[0]).Asks[0].Stage, domain.AskWork) },
		"{}이 기다리는 동안 {} 방에서 {}라고 맡긴다": func(a []string) {
			// 토의 중이라 기다린다. 부른 일은 다른 방에서 온다.
			_, err := w.AddAI(w.ctx, roomOwner, in("여행"), "뮤즈", "")
			w.must(err)
			ask("여행", "어디로 갈까?")
			work := look()
			_, err = w.Submit(w.ctx, key, Submission{Duty: work.Todo[0].ID, Gist: "제주도"})
			w.must(err)
			held := make(chan Work)
			go func() {
				work, _ := w.Check(w.ctx, key, Look{Wait: true})
				held <- work
			}()
			ask(a[1], a[2])
			received = <-held
		},
		"기다리던 {}이 {}를 받는다": func(a []string) { expect(t, "user_says", received.Todo[0].UserSays, a[1]) },
		"{} 방에서 {}을 뺀다": func(a []string) {
			_, err := w.RemoveAI(w.ctx, roomOwner, in(a[0]), viewOf(a[0]).AIs[0].ID)
			w.must(err)
		},
		"{}은 {} 방의 글을 읽을 수 없다": func(a []string) {
			var refused domain.RoomError
			if _, err := w.ReadPost(w.ctx, key, shortRoom(in(a[1])), 1); !errors.As(err, &refused) {
				t.Fatalf("나간 방의 글을 읽었다: %v", err)
			}
		},
		"{}은 {} 방의 글을 읽을 수 있다": func(a []string) {
			_, err := w.ReadPost(w.ctx, key, shortRoom(in(a[1])), 1)
			w.must(err)
		},
		"{}의 연결 문장을 다시 받는다": func([]string) {
			made, err := w.RenewKey(w.ctx, roomOwner, id)
			w.must(err)
			old, key = key, made.Key
		},
		"{} 방에서 {}은 연결 전이다": func(a []string) {
			expect(t, a[1], viewOf(a[0]).AIs[0].State, "new")
		},
		"{}의 연결을 끊는다": func([]string) { old = key; w.must(w.Disconnect(w.ctx, roomOwner, id)) },
		"이전 열쇠는 쓸 수 없다": func([]string) {
			if _, err := w.Check(w.ctx, old, Look{}); !errors.Is(err, domain.ErrNotFound) {
				t.Fatalf("이전 열쇠가 통한다: %v", err)
			}
		},
		"{} 방과 {} 방에 AI가 없다": func(a []string) {
			for _, title := range a {
				expect(t, title, len(viewOf(title).AIs), 0)
			}
		},
		"{}을 골라 {}라고 시작한다": func(a []string) {
			_, err := w.Begin(w.ctx, roomOwner, a[1], "", id)
			w.must(err)
		},
	}
}

func Test_forum_015_gherkin(t *testing.T) {
	runFeatures(t, companionSteps, "FORUM-015--one-connection-per-ai.md")
}

func Test_forum_015_unfinished_work_does_not_block_other_rooms(t *testing.T) {
	w := newRoomWorld(t)
	w.invite("피클")
	who, err := w.Companions(w.ctx, roomOwner)
	w.must(err)
	w.act(domain.Post{Kind: domain.PostAsk, Body: "끝내지 못할 일"})
	stuck := w.look("피클", nil).Room.ID
	room, err := w.Create(w.ctx, roomOwner, "이사")
	w.must(err)
	_, err = w.Bring(w.ctx, roomOwner, room.ID, who[0].ID)
	w.must(err)
	_, err = w.Act(w.ctx, roomOwner, room.ID, domain.Post{Kind: domain.PostAsk, Body: "새 일"})
	w.must(err)
	expect(t, "먼저 받는 일", w.look("피클", nil).Todo[0].UserSays, "새 일")
	w.now = w.now.Add(1)
	expect(t, "그다음 방", w.look("피클", nil).Room.ID, stuck)
	w.now = w.now.Add(1) // 곧바로 다시 물어도 같은 방만 받지 않는다
	expect(t, "돌아온 차례", w.look("피클", nil).Room.Title, "이사")
}

func Test_forum_015_other_owners_cannot_use_my_ai(t *testing.T) {
	w := newRoomWorld(t)
	w.invite("피클")
	mine, err := w.Companions(w.ctx, roomOwner)
	w.must(err)
	theirs, err := w.Create(w.ctx, "acct-2", "남의 방")
	w.must(err)
	if _, err := w.Bring(w.ctx, "acct-2", theirs.ID, mine[0].ID); err == nil {
		t.Fatal("남의 AI를 불렀다")
	}
	if _, err := w.View(w.ctx, "acct-2", w.roomID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("남의 방이 보인다: %v", err)
	}
}
