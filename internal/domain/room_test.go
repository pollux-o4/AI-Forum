package domain

import (
	"encoding/json"
	"errors"
	"fmt"
	"math/rand/v2"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

// 검증: DATA-004, FORUM-007, FORUM-008, COST-001. 정해 둔 예시가 아니라 임의의 순서에서 늘 참이어야 하는 것.

var roomStart = time.Date(2026, 12, 23, 9, 0, 0, 0, time.UTC)

// roomWalk makes plausible and implausible posts; Apply decides which of them count.
type roomWalk struct {
	*rand.Rand
	state RoomState
	log   []Post
}

// length is mostly short, and sometimes empty, exactly at the limit or just over it.
func (w *roomWalk) length(limit int) int {
	switch w.IntN(16) {
	case 0:
		return 0
	case 1:
		return limit
	case 2:
		return limit + 1
	default:
		return 3
	}
}

// The AIs that wrote the brief may be gone when the user wants it written again.
func Test_forum_016_rewrites_with_the_late_ai_when_the_others_left(t *testing.T) {
	s := &RoomState{}
	do := func(p Post) error {
		p.Seq, p.At = s.Seq+1, roomStart
		return s.Apply(p)
	}
	for _, p := range []Post{
		{Kind: PostJoin, AI: &RoomAI{ID: "here", Name: "코덱스"}},
		{Kind: PostJoin, AI: &RoomAI{ID: "away", Name: "피클"}},
		{Kind: PostAsk, Body: "어디로 갈까?", Later: []string{"away"}},
		{Kind: PostOpinion, Ask: 3, From: "here", Gist: "제주도"},
		{Kind: PostBrief, Ask: 3, From: "here", Gist: "정리", Brief: testBrief("here", "here")},
		{Kind: PostOpinion, Ask: 3, From: "away", Gist: "태풍이 와요"},
		{Kind: PostLeave, To: "here"},
		{Kind: PostRetry, Ask: 3},
	} {
		if err := do(p); err != nil {
			t.Fatalf("%s: %v", p.Kind, err)
		}
	}
	if a := s.Asks[0]; a.Stage != AskBrief || a.Organizer != "away" {
		t.Fatalf("stage %s, organizer %q", a.Stage, a.Organizer)
	}
}

// gist is different every time, so that saying something new never looks like a repetition.
func (w *roomWalk) gist() string {
	text := strconv.FormatInt(w.state.Seq+1, 10) + strings.Repeat("요", GistMaxRunes+1)
	return string([]rune(text)[:w.length(GistMaxRunes)])
}

func (w *roomWalk) someone() string { return fmt.Sprintf("ai%d", w.IntN(4)) }

func (w *roomWalk) next() Post {
	kinds := []PostKind{
		PostJoin, PostLeave, PostAsk, PostAsk, PostAdd, PostAdd, PostAdd, PostAdd, PostOpinion, PostRebut, PostReply, PostBrief, PostChoose,
		PostReport, PostConfirm, PostRedo, PostHandOff, PostSkip, PostStop, PostFail, PostRetry, PostTake,
	}
	p := Post{
		Seq: w.state.Seq + 1, At: roomStart.Add(time.Duration(w.state.Seq) * time.Minute),
		Kind: kinds[w.IntN(len(kinds))], From: w.someone(), To: w.someone(), Job: w.IntN(3),
		Gist: w.gist(), Body: strings.Repeat("말", w.length(AskMaxRunes)),
		Pass: w.IntN(4) == 0, Blocked: w.IntN(4) == 0, Option: []string{"a", "b", "x"}[w.IntN(3)],
	}
	if w.IntN(2) == 0 {
		p.Evidence = []string{"https://example.com"}
	}
	if n := len(w.state.Asks); n > 0 {
		p.Ask = w.state.Asks[w.IntN(n)].Seq
	}
	// Half of the time do exactly what is due, so that walks get past the first stage.
	if open := w.state.Open(); len(open) > 0 && w.IntN(2) == 0 {
		a := open[w.IntN(len(open))]
		p.Ask = a.Seq
		switch missing := a.Missing(); {
		case len(missing) > 0:
			p.From = missing[w.IntN(len(missing))]
			p.Kind = map[AskStage]PostKind{AskOpinion: PostOpinion, AskRebut: PostRebut, AskReply: PostReply, AskBrief: PostBrief, AskLead: PostTake}[a.Stage]
			if a.Stage == AskRebut {
				p.On = a.Opinions[w.IntN(len(a.Opinions))].Seq
			}
			if owed := a.Points.OwedBy(p.From); a.Stage == AskReply {
				p.On, _ = strconv.ParseInt(owed[w.IntN(len(owed))].ID, 10, 64)
			}
		case a.Stuck:
			p.Kind = PostRetry
		case a.Stage == AskChoose:
			p.Kind = PostChoose
		default:
			p.Job = w.IntN(len(a.Jobs)) + 1
			p.From, p.Kind = a.Jobs[p.Job-1].To, PostReport
		}
		if len(a.Later) > 0 && w.IntN(3) == 0 { // one that nobody waited for comes at any stage
			p.From, p.Kind = a.Later[w.IntN(len(a.Later))], PostOpinion
			return p
		}
		if p.From != FromUser && a.Stage != AskChoose && !a.Stuck && w.IntN(6) == 0 {
			p.Kind = PostFail
		}
	}
	switch p.Kind {
	case PostJoin:
		id := w.someone()
		p.AI = &RoomAI{ID: id, Name: "이름 " + id}
	case PostAsk:
		if w.IntN(2) == 0 {
			p.To = ""
		}
		for _, ai := range w.state.AIs {
			if w.IntN(3) == 0 {
				p.Later = append(p.Later, ai.ID)
			} else if w.IntN(2) == 0 {
				p.Leads = append(p.Leads, ai.ID)
			}
		}
	case PostTake:
		p.Discuss = w.IntN(3) == 0
		for range w.IntN(4) {
			p.Jobs = append(p.Jobs, JobPlan{To: w.someone(), Title: "몫", DoneWhen: "있다"})
		}
	case PostBrief:
		p.Brief = testBrief(w.someone(), w.someone())
	}
	return p
}

func testBrief(first, second string) *Brief {
	option := func(id string, scores ...int) Option {
		return Option{ID: id, Title: "대안 " + id, Scores: []OptionScore{{CriterionID: "c1", Score: scores[0]}, {CriterionID: "c2", Score: scores[1]}}}
	}
	return &Brief{
		DecisionDraft: DecisionDraft{
			Criteria: []Criterion{{ID: "c1", Name: "비용", Weight: 2}, {ID: "c2", Name: "시간", Weight: 1}},
			Options:  []Option{option("a", 5, 3), option("b", 2, 4)},
		},
		Jobs: map[string][]JobPlan{
			"a": {{To: first, Title: "알아보기", DoneWhen: "링크가 있다"}, {To: second, Title: "예약", DoneWhen: "번호가 있다"}},
		},
	}
}

func snapshotOf(t *testing.T, s *RoomState) string {
	t.Helper()
	raw, err := json.Marshal(struct {
		State *RoomState
		Open  int
	}{s, len(s.Open())})
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func dutyIDs(s *RoomState) map[string][]Duty {
	out := map[string][]Duty{}
	for _, ai := range s.AIs {
		out[ai.ID] = s.Duties(ai.ID)
	}
	return out
}

func briefingRunes(b Briefing) int {
	n := 0
	var count func(reflect.Value)
	count = func(v reflect.Value) {
		switch v.Kind() {
		case reflect.String:
			n += utf8.RuneCountInString(v.String())
		case reflect.Slice:
			for i := range v.Len() {
				count(v.Index(i))
			}
		case reflect.Struct:
			for i := range v.NumField() {
				count(v.Field(i))
			}
		case reflect.Pointer:
			if !v.IsNil() {
				count(v.Elem())
			}
		}
	}
	for _, task := range b.Todo {
		task.ID, task.Do, task.AIs = "", "", nil
		count(reflect.ValueOf(task))
	}
	count(reflect.ValueOf(b.Decided))
	return n
}

func TestRoomInvariantsUnderAnyOrder(t *testing.T) {
	t.Parallel()
	reached, reviewed := map[AskStage]int{}, 0
	for seed := range uint64(100) {
		w := &roomWalk{Rand: rand.New(rand.NewPCG(seed, 7))}
		for range 60 {
			p := w.next()
			before, owedBefore := snapshotOf(t, &w.state), dutyIDs(&w.state)
			var stageBefore AskStage
			if a := w.state.FindAsk(p.Ask); a != nil {
				stageBefore = a.Stage
			}
			if err := w.state.Apply(p); err != nil {
				if after := snapshotOf(t, &w.state); after != before {
					t.Fatalf("seed %d: 거절한 %s 기록이 상태를 바꿨다 (%v)\n%s\n%s", seed, p.Kind, err, before, after)
				}
				continue
			}
			w.log = append(w.log, p)
			reviewed += checkRoom(t, seed, &w.state, reached)
			if a := w.state.FindAsk(p.Ask); a != nil && a.Stage == stageBefore && p.From != FromUser {
				quiet := p.Kind == PostOpinion || p.Kind == PostRebut || p.Kind == PostReport
				for ai, owed := range dutyIDs(&w.state) {
					if quiet && ai != p.From && !reflect.DeepEqual(owed, owedBefore[ai]) {
						t.Fatalf("seed %d: %s의 %s 글이 %s를 깨웠다", seed, p.From, p.Kind, ai)
					}
				}
			}
		}
		var replayed RoomState
		for _, p := range w.log {
			if err := replayed.Apply(p); err != nil {
				t.Fatalf("seed %d: 기록을 다시 적용하지 못했다: %v", seed, err)
			}
		}
		if got, want := snapshotOf(t, &replayed), snapshotOf(t, &w.state); got != want {
			t.Fatalf("seed %d: 다시 적용한 상태가 다르다\n%s\n%s", seed, got, want)
		}
	}
	if reviewed == 0 {
		t.Error("임의 순서가 추천안 검토에 닿지 못해 검사가 비어 있다")
	}
	for _, stage := range []AskStage{AskLead, AskOpinion, AskRebut, AskReply, AskBrief, AskChoose, AskWork, AskClosed} {
		if reached[stage] == 0 {
			t.Errorf("임의 순서가 %s 단계에 닿지 못해 검사가 비어 있다", stage)
		}
	}
}

func checkRoom(t *testing.T, seed uint64, s *RoomState, reached map[AskStage]int) (reviewed int) {
	t.Helper()
	if len(s.Open()) > MaxOpenAsks || len(s.AIs) > MaxRoomAIs {
		t.Fatalf("seed %d: 상한을 넘었다", seed)
	}
	open := 0
	for _, a := range s.Asks {
		reached[a.Stage]++
		if len(a.Notes) > MaxNotes || twice(a.Opinions) || twice(a.Rebuts) {
			t.Fatalf("seed %d: 덧붙인 말이 상한을 넘었거나 한 AI가 두 번 말했다: %+v", seed, a)
		}
		for _, ai := range a.Later {
			if _, here := s.AI(ai); slices.Contains(a.Crew, ai) || spoke(a.Opinions, ai) || a.Stage != AskClosed && !here {
				t.Fatalf("seed %d: %s을 기다리면서 나중에 올 AI로도 셌다: %+v", seed, ai, a)
			}
		}
		if a.Stage != AskClosed {
			open++
			if !slices.Contains(s.Open(), a) {
				t.Fatalf("seed %d: 진행 중인 일 %d이 목록에 없다", seed, a.Seq)
			}
		}
	}
	if open != len(s.Open()) {
		t.Fatalf("seed %d: 끝난 일이 진행 중 목록에 남았다", seed)
	}
	for _, a := range s.Open() {
		if !movable(s, a) {
			t.Fatalf("seed %d: 아무도 움직일 수 없는 일이 있다: %+v", seed, a)
		}
	}
	for _, ai := range s.AIs {
		b := s.Briefing(ai.ID, nil, s.At)
		if n := briefingRunes(b); n > BriefingMaxRunes {
			t.Fatalf("seed %d: 따라잡기 %d자가 상한 %d자를 넘었다", seed, n, BriefingMaxRunes)
		}
		for _, task := range b.Todo {
			if task.Do == DutyOpinion && len(task.Others) > 0 {
				t.Fatalf("seed %d: 의견을 모으는 중에 남의 의견이 보인다", seed)
			}
			if task.Do == DutyReview {
				reviewed++
			}
			if d, ok := ParseDutyID(task.ID); !ok || d.ID() != task.ID {
				t.Fatalf("seed %d: 할 일 id를 되읽지 못한다: %s", seed, task.ID)
			}
		}
	}
	return reviewed
}

// An AI that keeps its reading position ends up with exactly what one that starts over is told, and is
// never told the same thing twice (FORUM-007).
func TestForum007UnseenPartsAddUpToTheWhole(t *testing.T) {
	t.Parallel()
	partial := 0
	for seed := range uint64(150) {
		w := &roomWalk{Rand: rand.New(rand.NewPCG(seed, 11))}
		seen, known := map[string]Seen{}, map[string]map[string]bool{}
		for range 80 {
			if err := w.state.Apply(w.next()); err != nil || w.IntN(3) == 0 {
				continue // looking only now and then: news has to wait for the next look
			}
			for _, ai := range w.state.AIs {
				if known[ai.ID] == nil {
					known[ai.ID] = map[string]bool{}
				}
				fresh := w.state.Briefing(ai.ID, seen[ai.ID], w.state.At)
				seen[ai.ID] = fresh.Seen
				for _, fact := range factsOf(fresh) {
					if known[ai.ID][fact] {
						t.Fatalf("seed %d: %s에게 두 번 전했다: %s", seed, ai.ID, fact)
					}
					known[ai.ID][fact] = true
				}
				for _, task := range fresh.Todo { // the dispute to answer is always there, so it may repeat
					if task.About != nil {
						known[ai.ID][disputeFact(task, *task.About)] = true
					}
				}
				for fact := range known[ai.ID] { // a finished ask is forgotten; reopened, it is told again
					ask, _ := strconv.ParseInt(strings.Fields(fact)[0], 10, 64)
					if _, following := fresh.Seen[ask]; !following {
						delete(known[ai.ID], fact)
					}
				}
				whole := w.state.Briefing(ai.ID, nil, w.state.At)
				if len(factsOf(fresh)) < len(factsOf(whole)) {
					partial++
				}
				for _, fact := range factsOf(whole) {
					if !known[ai.ID][fact] {
						t.Fatalf("seed %d: %s에게 전하지 않은 것이 있다: %s", seed, ai.ID, fact)
					}
				}
			}
		}
	}
	if partial == 0 {
		t.Fatal("줄어든 답이 한 번도 없어 검사가 비어 있다")
	}
}

func disputeFact(task Task, d Dispute) string {
	ask, _, _ := strings.Cut(task.ID, ".")
	return fmt.Sprint(ask, " dispute ", d.Post, d.Last, d.LastBy, d.Status)
}

// factsOf lists what a briefing tells about other AIs' words and the user's.
func factsOf(b Briefing) []string {
	var facts []string
	for _, task := range b.Todo {
		ask, _, _ := strings.Cut(task.ID, ".")
		if task.UserSays != "" {
			facts = append(facts, ask+" says")
		}
		for _, line := range task.Others {
			facts = append(facts, fmt.Sprint(ask, " line ", line.Post))
		}
		for _, d := range task.Disputes {
			facts = append(facts, disputeFact(task, d))
		}
	}
	return facts
}

func twice(voices []Voice) bool {
	seen := map[string]bool{}
	for _, v := range voices {
		if seen[v.AI] {
			return true
		}
		seen[v.AI] = true
	}
	return false
}

// movable: some AI in the room owes something, or the user has something to press.
func movable(s *RoomState, a *Ask) bool {
	if a.Stuck || a.Stage == AskChoose {
		return a.NeedsOwner()
	}
	if a.Stage == AskWork {
		return slices.ContainsFunc(a.Jobs, func(j Job) bool {
			_, here := s.AI(j.To)
			return j.Status == JobBlocked || j.Status == JobReported || (j.Status == JobAssigned && here)
		})
	}
	missing := a.Missing()
	return len(missing) > 0 && !slices.ContainsFunc(missing, func(id string) bool { _, here := s.AI(id); return !here })
}

// Posts written under the earlier rules must still apply, or their room cannot be opened.
func TestData004EarlierLogsStillOpen(t *testing.T) {
	var s RoomState
	for i, p := range []Post{
		{Kind: PostJoin, AI: &RoomAI{ID: "ai0", Name: "가"}},
		{Kind: PostJoin, AI: &RoomAI{ID: "ai1", Name: "나"}},
		{Kind: PostAsk, From: FromUser, Body: "어디로 갈까?"},
		{Kind: PostOpinion, From: "ai0", Ask: 3, Gist: "제주도", Evidence: strings.Split("1 2 3 4 5 6 7", " ")},
		{Kind: PostOpinion, From: "ai1", Ask: 3, Gist: "부산"},
		{Kind: PostRebut, From: "ai0", Ask: 3, Gist: "멀다"}, // rebuttals did not name an opinion
		{Kind: PostRebut, From: "ai1", Ask: 3, Pass: true},
		{Kind: PostBrief, From: "ai1", Ask: 3, Brief: testBrief("ai0", "ai1")},
	} {
		p.Seq, p.At = int64(i+1), roomStart
		if err := s.Apply(p); err != nil {
			t.Fatalf("%d번째 %s 기록을 거절했다: %v", p.Seq, p.Kind, err)
		}
	}
	if stage := s.Asks[0].Stage; stage != AskChoose {
		t.Fatalf("예전 기록의 단계가 %s이다", stage)
	}
}

func TestCost002FullRoomTakesNoNewAsk(t *testing.T) {
	var s RoomState
	if err := s.Apply(Post{Seq: 1, Kind: PostJoin, AI: &RoomAI{ID: "ai0", Name: "가"}}); err != nil {
		t.Fatal(err)
	}
	s.Seq = MaxRoomPosts
	var refused RoomError
	if err := s.Apply(Post{Seq: MaxRoomPosts + 1, Kind: PostAsk, Body: "하나 더"}); !errors.As(err, &refused) {
		t.Fatalf("가득 찬 방이 새 부탁을 받았다: %v", err)
	}
}

func TestCost001BriefingStaysShortInALongRoom(t *testing.T) {
	t.Parallel()
	length := func(rounds int) int {
		var s RoomState
		put := func(p Post) {
			t.Helper()
			p.Seq, p.At = s.Seq+1, roomStart
			if err := s.Apply(p); err != nil {
				t.Fatal(err)
			}
		}
		for _, id := range []string{"ai0", "ai1"} {
			put(Post{Kind: PostJoin, AI: &RoomAI{ID: id, Name: id}})
		}
		for range rounds {
			put(Post{Kind: PostAsk, From: FromUser, Body: "어디로 갈까?"})
			ask := s.Seq
			for _, kind := range []PostKind{PostOpinion, PostRebut} {
				put(Post{Kind: kind, From: "ai0", Ask: ask, Gist: "요약", Body: strings.Repeat("긴 본문", 500)})
				put(Post{Kind: kind, From: "ai1", Ask: ask, Gist: "요약", Body: strings.Repeat("긴 본문", 500)})
			}
			brief := testBrief("ai0", "ai1")
			brief.Jobs = nil
			put(Post{Kind: PostBrief, From: "ai1", Ask: ask, Brief: brief})
			put(Post{Kind: PostChoose, From: FromUser, Ask: ask, Option: "a"})
		}
		put(Post{Kind: PostAsk, From: FromUser, To: "ai0", Body: "정리해 줘"})
		raw, err := json.Marshal(s.Briefing("ai0", nil, s.At))
		if err != nil {
			t.Fatal(err)
		}
		return len(raw)
	}
	if short, long := length(3), length(100); long > short+8 { // 할 일 번호의 자릿수만큼만 늘 수 있다
		t.Fatalf("기록이 길어지자 따라잡기가 %d바이트에서 %d바이트로 늘었다", short, long)
	}
}

func BenchmarkRoomApply(b *testing.B) {
	var s RoomState
	_ = s.Apply(Post{Seq: 1, Kind: PostJoin, AI: &RoomAI{ID: "ai0", Name: "a"}})
	for b.Loop() {
		_ = s.Apply(Post{Seq: s.Seq + 1, Kind: PostAsk, From: FromUser, Body: "일"})
		_ = s.Apply(Post{Seq: s.Seq + 1, Kind: PostReport, From: "ai0", Ask: s.Seq, Job: 1, Gist: "끝"})
	}
}
