package mock

import (
	"slices"
	"strings"

	"ai-forum/internal/domain"
)

type topicScore struct {
	score  int
	reason string
}

type topicOption struct {
	id      string
	title   string
	summary string
	scores  [2]topicScore
}

type topicJob struct {
	title    string
	doneWhen string
	report   string
}

type roomTopic struct {
	ask      string
	calm     string
	spark    string
	rebut    string
	reply    string
	criteria [2]domain.Criterion
	options  [2]topicOption
	jobs     [2]topicJob
}

var roomStarters = []string{
	"이번 주말에 뭐 하면 좋을까?",
	"새 노트북, 어떤 걸 살까?",
	"여행 준비를 나눠서 해 줘",
}

// RoomStarters returns the example room topics in display order.
func RoomStarters() []string {
	return slices.Clone(roomStarters)
}

var roomTopics = map[string]roomTopic{
	roomStarters[0]: {
		ask:   roomStarters[0],
		calm:  "집 근처에서 천천히 쉬며 산책과 독서로 에너지를 채워요.",
		spark: "가까운 전시나 새 동네에 다녀와 기분 전환을 해요.",
		rebut: "계속 집에만 있으면 주말이 금방 지나간 것처럼 느껴져요.",
		reply: "맞아요. 오후에만 짧게 나가고 저녁에는 집에서 쉴게요.",
		criteria: [2]domain.Criterion{
			{ID: "rest", Name: "휴식감", Weight: 3},
			{ID: "fresh", Name: "새로움", Weight: 2},
		},
		options: [2]topicOption{
			{
				id:      "half",
				title:   "반나절 외출 후 집에서 휴식",
				summary: "오후에 가까운 곳에 다녀온 뒤 저녁은 집에서 편하게 보내요.",
				scores: [2]topicScore{
					{score: 4, reason: "저녁 시간을 비워 두어 체력 부담이 적어요."},
					{score: 4, reason: "가까운 곳을 다녀오면 기분 전환이 돼요."},
				},
			},
			{
				id:      "full",
				title:   "하루 종일 근교 나들이",
				summary: "아침부터 저녁까지 밖에서 새 장소를 돌아봐요.",
				scores: [2]topicScore{
					{score: 2, reason: "이동이 길어 다음 날 피로가 남기 쉬워요."},
					{score: 5, reason: "새로운 풍경과 경험을 충분히 누릴 수 있어요."},
				},
			},
		},
		jobs: [2]topicJob{
			{title: "가까운 산책 코스나 전시 후보 정리", doneWhen: "갈 만한 곳과 운영 시간이 한눈에 보인다", report: "근처 공원과 소규모 전시 두 곳의 동선을 가볍게 정리했어요."},
			{title: "오후 외출 시간표와 저녁 계획 메모", doneWhen: "이동과 휴식 시간이 겹치지 않는다", report: "오후에 다녀와 저녁은 여유롭게 쉬는 시간표를 만들었어요."},
		},
	},
	roomStarters[1]: {
		ask:   roomStarters[1],
		calm:  "오래 써도 든든한 성능과 배터리 기준으로 고르면 후회가 적어요.",
		spark: "가볍고 들고 다니기 편한 모델을 우선 보는 게 좋아요.",
		rebut: "무거우면 결국 집에만 두게 되어 쓸 일이 줄어들어요.",
		reply: "맞아요. 무게와 배터리를 함께 보고 균형 잡힌 모델로 좁힐게요.",
		criteria: [2]domain.Criterion{
			{ID: "battery", Name: "배터리와 안정성", Weight: 3},
			{ID: "portable", Name: "휴대성", Weight: 2},
		},
		options: [2]topicOption{
			{
				id:      "balance",
				title:   "무게와 배터리의 균형",
				summary: "적당한 무게와 오래가는 배터리를 함께 갖춘 모델로 좁혀요.",
				scores: [2]topicScore{
					{score: 4, reason: "하루 작업에 버틸 배터리와 무난한 성능이 나와요."},
					{score: 4, reason: "가방에 넣고 다녀도 어깨 부담이 크지 않아요."},
				},
			},
			{
				id:      "light",
				title:   "가장 가벼운 노트북",
				summary: "가장 가벼운 무게에 초점을 맞춰 고르는 안이에요.",
				scores: [2]topicScore{
					{score: 2, reason: "얇은 구조라 발열이나 배터리가 아쉬울 수 있어요."},
					{score: 5, reason: "매일 들고 다니기에는 가장 편해요."},
				},
			},
		},
		jobs: [2]topicJob{
			{title: "자주 쓰는 작업별 필요 사양 정리", doneWhen: "화면 크기와 무게 기준이 정해진다", report: "문서 작업과 영상 시청에 맞춘 기본 사양 기준을 정리했어요."},
			{title: "후보 모델 비교표 틀 만들기", doneWhen: "무게·배터리·수리 조건을 나란히 볼 수 있다", report: "무게와 배터리, 보증 조건을 비교할 표 틀을 준비했어요."},
		},
	},
	roomStarters[2]: {
		ask:   roomStarters[2],
		calm:  "일정과 예약 확인을 먼저 끝내고 짐 챙기는 일은 뒤로 나눠요.",
		spark: "가볼 곳과 먹을 곳부터 먼저 골라 흐름을 잡으면 즐거워요.",
		rebut: "동선도 정하기 전에 예약부터 하면 나중에 바꾸기 번거로워요.",
		reply: "맞아요. 큰 동선을 먼저 잡고 숙소와 이동 예약을 이어서 할게요.",
		criteria: [2]domain.Criterion{
			{ID: "safe", Name: "차질 없는 준비", Weight: 3},
			{ID: "fun", Name: "여행 만족도", Weight: 2},
		},
		options: [2]topicOption{
			{
				id:      "split",
				title:   "큰 동선 확정 후 역할별 예약·짐 준비",
				summary: "핵심 일정만 먼저 정하고 예약과 준비물을 나눠 처리해요.",
				scores: [2]topicScore{
					{score: 5, reason: "일정 변경을 줄이면서 빠짐없이 챙기기 쉬워요."},
					{score: 4, reason: "가고 싶은 핵심 코스가 일정에 자연스럽게 들어가요."},
				},
			},
			{
				id:      "all",
				title:   "세부 일정과 예약을 한 번에 정리",
				summary: "하루 단위 코스와 모든 예약을 지금 한꺼번에 확정해요.",
				scores: [2]topicScore{
					{score: 3, reason: "한 번에 끝내지만 중간에 바꾸려면 손이 많이 가요."},
					{score: 3, reason: "빈틈은 없지만 현지에서 여유가 줄어들 수 있어요."},
				},
			},
		},
		jobs: [2]topicJob{
			{title: "핵심 동선과 숙소·이동 체크리스트 정리", doneWhen: "예약할 항목과 순서가 정리된다", report: "날짜별 핵심 동선과 예약 확인 목록을 먼저 정리했어요."},
			{title: "개인별 짐 목록과 당일 안내 메모", doneWhen: "챙길 물건이 빠짐없이 적혀 있다", report: "필수 준비물과 출발 당일 확인 사항을 나누어 적었어요."},
		},
	},
}

func quoteTopic(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return "이 주제"
	}
	r := []rune(s)
	if len(r) > 20 {
		s = string(r[:19]) + "…"
	}
	return "“" + s + "”"
}

func findRoomTopic(userSays string) roomTopic {
	trimmed := strings.TrimSpace(userSays)
	if t, ok := roomTopics[trimmed]; ok {
		return t
	}
	quoted := quoteTopic(trimmed)
	return roomTopic{
		ask:   trimmed,
		calm:  quoted + " 고민은 먼저 작게 해 보며 반응을 확인하는 편이 안전해요.",
		spark: quoted + " 고민은 방향을 바로 정해 빠르게 시작하는 편이 좋아요.",
		rebut: "작게 나눠 시도하면 같은 준비를 두 번 해야 할 수 있어요.",
		reply: "맞아요. 준비는 한 번에 하고 실행만 작게 나눠 볼게요.",
		criteria: [2]domain.Criterion{
			{ID: "safe", Name: "부담 적음", Weight: 3},
			{ID: "fast", Name: "결정 속도", Weight: 2},
		},
		options: [2]topicOption{
			{
				id:      "small",
				title:   "먼저 작게 해 보기",
				summary: "핵심만 먼저 시도한 뒤 결과를 보고 이어서 정해요.",
				scores: [2]topicScore{
					{score: 5, reason: "중간에 방향을 바꿔도 부담이 적어요."},
					{score: 3, reason: "확인 단계가 하나 늘어나 조금 천천히 끝나요."},
				},
			},
			{
				id:      "now",
				title:   "바로 정하기",
				summary: "기준을 정하고 오늘 안에 한 번에 결정해요.",
				scores: [2]topicScore{
					{score: 2, reason: "나중에 바꾸고 싶을 때 손이 더 갈 수 있어요."},
					{score: 5, reason: "고민 시간을 줄이고 바로 움직일 수 있어요."},
				},
			},
		},
		jobs: [2]topicJob{
			{title: "필요 사항 정리", doneWhen: "확인할 항목이 한눈에 정리된다", report: "먼저 확인해야 할 기본 항목들을 간단히 정리했어요."},
			{title: "실행 일정 메모", doneWhen: "언제 무엇을 할지 적혀 있다", report: "부담 없이 시작할 수 있는 짧은 실행 순서를 적었어요."},
		},
	}
}

func (t roomTopic) brief(ais []domain.RoomAI) *domain.Brief {
	options := make([]domain.Option, len(t.options))
	for i, o := range t.options {
		scores := make([]domain.OptionScore, len(t.criteria))
		for k, c := range t.criteria {
			scores[k] = domain.OptionScore{
				CriterionID: c.ID,
				Score:       o.scores[k].score,
				Reason:      o.scores[k].reason,
			}
		}
		options[i] = domain.Option{
			ID:      o.id,
			Title:   o.title,
			Summary: o.summary,
			Scores:  scores,
		}
	}
	plans := make([]domain.JobPlan, 0, len(t.jobs))
	for i, j := range t.jobs {
		if i < len(ais) {
			plans = append(plans, domain.JobPlan{To: ais[i].ID, Title: j.title, DoneWhen: j.doneWhen})
		}
	}
	return &domain.Brief{
		DecisionDraft: domain.DecisionDraft{
			Criteria: t.criteria[:],
			Options:  options,
		},
		Jobs: map[string][]domain.JobPlan{
			t.options[0].id: plans,
			t.options[1].id: plans,
		},
	}
}

func (t roomTopic) jobReport(task domain.Task) string {
	line := t.jobs[0].report
	if task.Job != nil && task.Job.Title == t.jobs[1].title {
		line = t.jobs[1].report
	}
	return line
}
