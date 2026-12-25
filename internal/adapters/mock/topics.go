package mock

import "ai-forum/internal/domain"

var groundRules = []string{
	"자기 처지에서 겪을 일을 근거로 말한다.",
	"발표는 서로 듣지 않고 준비하고, 토론에서 직접 묻고 반박한다.",
}

func audienceQuestion(id string, kind domain.QuestionKind, prompt string, upvotes int, voices ...domain.AudienceContribution) domain.QaBoardItem {
	return domain.QaBoardItem{ID: id, Kind: kind, Prompt: prompt, Upvotes: upvotes, Status: domain.QaStatusOpen, Contributions: voices}
}

func jobChange() Preset {
	return makePreset(
		"job-change",
		"이직할까, 남을까",
		"연봉이 오르는 새 회사로 옮길까, 익숙한 지금 회사에 남을까?",
		"더 받는 만큼 잃는 것도 있습니다. 돈, 사람, 성장, 생활을 함께 놓고 따져 봅니다.",
		domain.VenueHD2DHall,
		[]string{"더 많은 연봉과 익숙한 동료", "새로 배울 기회와 지금의 안정"},
		[]string{
			"연봉이 얼마나 올라야 옮길 만할까요?",
			"옮긴 뒤 맞지 않으면 어떻게 하나요?",
			"지금 회사에서 바꿀 수 있는 것은 없을까요?",
		},
		groundRules,
		[]domain.Participant{
			makeParticipant("keynote-han", "한지우 (여는 사람)", domain.RoleKeynoteSpeaker, "무엇이 아쉬운지 먼저 적어 보기", "커리어 상담", "전체 그림", "옮기고 싶은 이유가 돈인지 사람인지부터 나눠 봐야 한다", 35),
			makeParticipant("presenter-seo", "서도현 (세 번 옮긴 사람)", domain.RolePresenter, "지금 옮기면 얻는 것", "이직 경험", "기회와 성장", "기회가 왔을 때 옮겨 봐야 내 값과 실력을 알게 된다", 82),
			makeParticipant("presenter-min", "민채린 (한 회사 12년 차)", domain.RolePresenter, "남아서 쌓이는 것", "조직 생활", "안정과 사람", "함께 일하는 사람과 쌓인 믿음은 연봉표에 나오지 않는다", 68),
			makeParticipant("guest-kang", "강태윤 (돈을 보는 사람)", domain.RoleGuestPanelist, "실제로 남는 돈", "생활 경제", "돈과 시간", "출퇴근 시간과 퇴직금까지 넣어야 진짜 연봉 차이가 나온다", 74),
			makeParticipant("mod-yoon", "윤서아 (사회자)", domain.RoleModerator, "의견을 모으는 일", "진행", "균형", "서로 다른 근거를 나란히 놓으면 고를 수 있다", 40),
		},
		[]domain.QaBoardItem{
			audienceQuestion("qa-job-1", domain.QuestionCounterOpinion, "연봉은 올라도 야근이 늘면 결국 손해 아닌가요?", 14,
				domain.AudienceContribution{ID: "contrib-job-1", AuthorID: "aud-1", Kind: domain.ContributionExperience, Body: "저는 옮긴 뒤 출퇴근이 한 시간 늘어서 반년 만에 후회했어요."}),
			audienceQuestion("qa-job-2", domain.QuestionDeeper, "지금 회사에 연봉을 올려 달라고 먼저 말해 보는 건 어떨까요?", 9),
		},
		choices{
			{"그쪽 사람을 먼저 만나 보기", "옮길 회사에서 일하는 사람을 만나 하루를 들어 본 뒤 정합니다."},
			{"이번에 옮기기", "기회가 온 김에 새 회사로 갑니다."},
			{"남아서 조건 바꾸기", "지금 회사에 연봉과 역할을 다시 이야기합니다."},
		},
	)
}

func firstCar() Preset {
	return makePreset(
		"first-car",
		"차를 살까, 말까",
		"첫 차를 살까, 필요할 때만 빌려 탈까?",
		"편해지는 만큼 다달이 나가는 돈도 생깁니다. 내 생활에 맞는 쪽을 찾아봅니다.",
		domain.VenueCyberNeon,
		[]string{"언제든 떠나는 편리함과 다달이 나가는 돈", "내 것이라는 만족과 관리하는 수고"},
		[]string{
			"일주일에 몇 번 타야 사는 편이 나을까요?",
			"보험료와 주차비까지 넣으면 한 달에 얼마나 들까요?",
			"빌려 타다가 나중에 사도 늦지 않을까요?",
		},
		groundRules,
		[]domain.Participant{
			makeParticipant("keynote-lim", "임정호 (여는 사람)", domain.RoleKeynoteSpeaker, "내가 차를 쓰는 날 세어 보기", "생활 설계", "전체 그림", "사고 싶은 마음과 필요한 날을 나눠 세어 봐야 한다", 38),
			makeParticipant("presenter-choi", "최유진 (아이 둘 키우는 운전자)", domain.RolePresenter, "차가 있어서 달라지는 하루", "육아와 이동", "편리함과 시간", "급할 때 바로 움직일 수 있다는 것만으로 값을 한다", 78),
			makeParticipant("presenter-park", "박성민 (차 없이 5년)", domain.RolePresenter, "빌려 타는 생활의 실제", "대중교통 생활", "가벼운 생활", "가끔 쓰는 물건을 늘 갖고 있을 필요는 없다", 72),
			makeParticipant("guest-jeong", "정다은 (돈을 보는 사람)", domain.RoleGuestPanelist, "한 달에 드는 돈 모두 적기", "생활 경제", "돈과 시간", "찻값보다 보험료와 주차비, 수리비가 오래 따라온다", 65),
			makeParticipant("mod-bae", "배지훈 (사회자)", domain.RoleModerator, "의견을 모으는 일", "진행", "균형", "서로 다른 근거를 나란히 놓으면 고를 수 있다", 40),
		},
		[]domain.QaBoardItem{
			audienceQuestion("qa-car-1", domain.QuestionFollowUp, "중고차부터 시작하면 부담이 많이 줄어들까요?", 17,
				domain.AudienceContribution{ID: "contrib-car-1", AuthorID: "aud-2", Kind: domain.ContributionExperience, Body: "저는 중고차로 1년 타 보고 나서야 어떤 차가 맞는지 알았어요."}),
			audienceQuestion("qa-car-2", domain.QuestionDeeper, "주말에만 쓴다면 빌려 타는 쪽이 정말 더 쌀까요?", 12),
		},
		choices{
			{"한 달 빌려 타 보기", "평소 다니는 길을 빌린 차로 다녀 본 뒤 정합니다."},
			{"지금 사기", "마음에 둔 차를 바로 삽니다."},
			{"차 없이 지내기", "지금처럼 다니고 급할 때만 택시를 탑니다."},
		},
	)
}

func parentsTrip() Preset {
	return makePreset(
		"parents-trip",
		"부모님과 떠나는 여행",
		"부모님 모시고 가는 첫 해외여행, 패키지가 좋을까 자유여행이 좋을까?",
		"편하게 모시는 것과 우리끼리 천천히 다니는 것 사이에서 고릅니다.",
		domain.VenueTwilightStudio,
		[]string{"편하게 따라가는 여행과 우리 속도의 여행", "미리 정한 비용과 그때그때 고르는 즐거움"},
		[]string{
			"부모님이 하루에 얼마나 걸으실 수 있나요?",
			"여행지에서 아프시면 누가 어떻게 돕나요?",
			"부모님이 정말 원하시는 것은 무엇일까요?",
		},
		groundRules,
		[]domain.Participant{
			makeParticipant("keynote-oh", "오하람 (여는 사람)", domain.RoleKeynoteSpeaker, "부모님께 먼저 여쭤볼 것", "가족 여행", "전체 그림", "가고 싶은 곳보다 힘들어하시는 것부터 여쭤봐야 한다", 32),
			makeParticipant("presenter-kwon", "권나연 (자유여행을 다녀온 딸)", domain.RolePresenter, "우리 속도로 다니는 하루", "자유여행", "추억과 여유", "일정을 비워 둔 날에 가장 오래 남는 추억이 생긴다", 80),
			makeParticipant("presenter-song", "송민재 (여행 인솔 15년)", domain.RolePresenter, "길 위에서 생기는 일", "단체여행 인솔", "안전과 편안함", "말이 안 통하는 곳에서 아프실 때 도와줄 사람이 있어야 한다", 76),
			makeParticipant("guest-jang", "장하늘 (돈을 보는 사람)", domain.RoleGuestPanelist, "여행이 끝난 뒤의 총비용", "생활 경제", "돈과 시간", "현지에서 더 내는 돈까지 넣어야 제대로 비교된다", 62),
			makeParticipant("mod-shin", "신유림 (사회자)", domain.RoleModerator, "의견을 모으는 일", "진행", "균형", "서로 다른 근거를 나란히 놓으면 고를 수 있다", 40),
		},
		[]domain.QaBoardItem{
			audienceQuestion("qa-trip-1", domain.QuestionCounterOpinion, "패키지는 버스 타는 시간이 길어서 더 힘드시지 않을까요?", 15),
			audienceQuestion("qa-trip-2", domain.QuestionDeeper, "자유여행에 하루만 현지 안내를 붙이는 방법은 어떤가요?", 11),
		},
		choices{
			{"자유여행에 하루 안내 붙이기", "천천히 다니되, 어려운 날 하루만 현지 안내를 받습니다."},
			{"전부 우리끼리 다니기", "숙소와 일정을 모두 직접 정합니다."},
			{"패키지로 다녀오기", "정해진 일정을 따라 편하게 다녀옵니다."},
		},
	)
}
