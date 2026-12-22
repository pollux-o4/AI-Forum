package mock

import (
	"slices"
	"strings"

	"ai-forum/internal/domain"
)

// Preset defines a curated Korean forum scenario with a diverse participant lineup,
// default opening frame, and seeded audience Q&A items.
type Preset struct {
	ID            string                 `json:"id"`
	Title         string                 `json:"title"`
	Topic         string                 `json:"topic"`
	Description   string                 `json:"description"`
	VenueTheme    domain.VenueTheme      `json:"venue_theme"`
	TensionAxes   []string               `json:"tension_axes"`
	CoreQuestions []string               `json:"core_questions"`
	Participants  []domain.Participant   `json:"participants"`
	DefaultFrame  domain.DiscussionFrame `json:"default_frame"`
	SeedQaItems   []domain.QaBoardItem   `json:"seed_qa_items"`
}

func makeParticipant(id, name string, role domain.ParticipantRole, subtopic, pDomain, lens, stance string, provocation int) domain.Participant {
	return domain.Participant{
		ID:       id,
		Name:     name,
		Role:     role,
		Subtopic: subtopic,
		Perspective: domain.Perspective{
			Domain:           pDomain,
			Lens:             lens,
			Stance:           stance,
			ProvocationLevel: provocation,
		},
	}
}

func makePreset(
	id, title, topic, description string,
	venueTheme domain.VenueTheme,
	tensionAxes, coreQuestions, scopeAndRules []string,
	participants []domain.Participant,
	seedQaItems []domain.QaBoardItem,
) Preset {
	subtopics := make([]string, 0, len(participants))
	for _, p := range participants {
		if p.Role == domain.RolePresenter || p.Role == domain.RoleGuestPanelist {
			subtopics = append(subtopics, p.Subtopic)
		}
	}
	return Preset{
		ID:            id,
		Title:         title,
		Topic:         topic,
		Description:   description,
		VenueTheme:    venueTheme,
		TensionAxes:   slices.Clone(tensionAxes),
		CoreQuestions: slices.Clone(coreQuestions),
		Participants:  participants,
		DefaultFrame: domain.DiscussionFrame{
			FramedBy:      domain.FrameByKeynoteSpeaker,
			CoreQuestions: slices.Clone(coreQuestions),
			ScopeAndRules: slices.Clone(scopeAndRules),
			Subtopics:     subtopics,
			TensionAxes:   slices.Clone(tensionAxes),
		},
		SeedQaItems: seedQaItems,
	}
}

// Presets returns the 3 curated Korean forum presets.
func Presets() []Preset {
	return []Preset{
		makePreset(
			"solo-ai-vs-saas",
			"1인 AI 스타트업 vs 기존 SaaS",
			"1인 AI 스타트업은 기존 SaaS의 해자를 무너뜨릴 수 있는가?",
			"초저비용 에이전트 자동화가 가져온 제품 개발 속도 혁명과, 엔터프라이즈 SaaS가 구축한 데이터·유통·신뢰 해자의 정면 충돌을 다룹니다.",
			domain.VenueHD2DHall,
			[]string{
				"개발·운영 속도 vs 엔터프라이즈 신뢰·컴플라이언스",
				"단일 워크플로우 대체 vs 복합 시스템 통합 해자",
				"마진 압박형 초저가 모델 vs 고부가가치 번들링 전략",
			},
			[]string{
				"기존 SaaS 고객이 전환 비용을 감수하고 1인 AI 스타트업으로 이동할 결정적 계기는 무엇인가?",
				"에이전트가 UI를 대체할 때 기존 SaaS의 워크플로우 락인은 얼마나 지속될 수 있는가?",
				"1인 창업자가 B2B 보안·SLA·유통 병목을 돌파할 현실적인 해법은 무엇인가?",
			},
			[]string{
				"근거 없는 과장 대신 전환 비용·유지보수 비용·유통 효율 등 검증 가능한 지표를 제시한다.",
				"발표 단계에서는 상호 블라인드 독립 발표를 유지하고, 패널 토론에서 직접 반박을 수행한다.",
			},
			[]domain.Participant{
				makeParticipant("keynote-han", "한지우 (기조연설자)", domain.RoleKeynoteSpeaker, "AI 에이전트 경제와 소프트웨어 산업 구조 재편", "산업 전략 및 기술 경제", "Macro Structure", "중립적 프레이밍 — 속도 혁명과 신뢰 해자의 비대칭을 모두 조명", 35),
				makeParticipant("presenter-seo", "서도현 (1인 창업가)", domain.RolePresenter, "초소형 팀의 제품 반복 속도와 마진 구조", "AI 프로덕트 및 그로스", "Unit Economics & Velocity", "1인 AI 스타트업이 SaaS의 비대한 비용 구조를 해체할 수 있다", 82),
				makeParticipant("presenter-min", "민채린 (엔터프라이즈 CTO)", domain.RolePresenter, "데이터 거버넌스, SLA, 유통 채널의 방어력", "엔터프라이즈 아키텍처 및 보안", "Enterprise Trust & Moat", "기존 SaaS의 진짜 해자는 코드가 아니라 신뢰·규제·통합 이력이다", 68),
				makeParticipant("guest-kang", "강태윤 (VC 파트너)", domain.RoleGuestPanelist, "자본 배분과 카테고리 승자의 조건", "벤처 투자 및 시장 구조", "Capital & Distribution", "해자는 기술이 아니라 유통 독점과 전환 비용의 합에서 결정된다", 74),
				makeParticipant("mod-yoon", "윤서아 (모더레이터)", domain.RoleModerator, "쟁점 수렴 및 질의응답 조율", "포럼 진행 및 메타 분석", "Synthesis & Balance", "양측 주장의 숨겨진 전제를 드러내고 검증 가능한 질문으로 정리", 40),
			},
			[]domain.QaBoardItem{
				{
					ID: "qa-solo-1", Kind: domain.QuestionCounterOpinion,
					Prompt:  "단순 CRM이나 헬프데스크는 대체되어도, 감사 로그와 권한 체계가 얽힌 ERP는 1인 팀이 감당하기 어렵지 않나요?",
					Upvotes: 14, Status: domain.QaStatusOpen,
					Contributions: []domain.AudienceContribution{
						{ID: "contrib-solo-1", AuthorID: "aud-1", Kind: domain.ContributionExperience, Body: "금융권에서 50명 규모의 SaaS 벤더도 보안 실사 통과에만 9개월이 걸렸습니다."},
					},
				},
				{
					ID: "qa-solo-2", Kind: domain.QuestionDeeper,
					Prompt:  "1인 AI 스타트업이 살아남으려면 SaaS를 대체하는 것이 아니라 기존 SaaS의 유통망 위에 얹히는 편이 유리한가요?",
					Upvotes: 9, Status: domain.QaStatusOpen,
				},
			},
		),
		makePreset(
			"oss-vs-frontier",
			"오픈소스 AI vs 프론티어 독점 모델",
			"오픈소스 AI는 프론티어 독점 모델을 대체할 수 있는가?",
			"가중치 공개·로컬 배포·커스터마이징의 확산이 천문학적 자본이 투입된 프론티어 독점 연구소의 우위를 따라잡을 수 있는지 따집니다.",
			domain.VenueCyberNeon,
			[]string{
				"투명성·주권·커스터마이징 vs 최상위 추론 성능·안전성 통제",
				"분산 생태계의 빠른 증류 vs 대규모 컴퓨트 집중 투자",
				"총소유비용(TCO) 최적화 vs API 즉시성과 무운영 부담",
			},
			[]string{
				"프론티어 모델의 성능 격차가 6~12개월 내 좁혀진다면 독점 API의 가격 결정력은 어떻게 변하는가?",
				"규제·보안·데이터 주권 요구는 오픈소스 배포를 표준으로 만들 수 있는가?",
				"대규모 추론 인프라와 유지보수 인력 비용을 포함한 실제 TCO의 손익분기점은 어디인가?",
			},
			[]string{
				"단순 벤치마크 수치가 아닌 지연시간, 장애 대응, 운영 인력을 포함해 비교한다.",
				"오픈소스와 독점 모델이 공존하는 하이브리드 아키텍처 가능성도 함께 검토한다.",
			},
			[]domain.Participant{
				makeParticipant("keynote-lim", "임정호 (기조연설자)", domain.RoleKeynoteSpeaker, "개방형 생태계와 폐쇄형 연구소의 기술 수렴 속도", "AI 연구 생태계 및 정책", "Ecosystem Convergence", "성능 격차의 주기적 수렴과 도메인별 이분화를 객관적으로 제시", 38),
				makeParticipant("presenter-choi", "최유진 (오픈소스 메인테이너)", domain.RolePresenter, "파인튜닝, 양자화, 데이터 주권의 실질적 우위", "오픈소스 LLM 인프라", "Openness & Sovereignty", "실무 워크로드의 90%는 오픈소스 로컬 모델로 더 싸고 안전하게 대체 가능하다", 85),
				makeParticipant("presenter-park", "박성민 (프론티어 연구원)", domain.RolePresenter, "스케일링 법칙, 안전 정렬, 최전선 추론 능력", "프론티어 모델 연구", "Frontier Capability & Safety", "새로운 패러다임을 여는 추론과 안전 검증은 독점 프론티어 연구소만 감당할 수 있다", 72),
				makeParticipant("guest-jeong", "정다은 (클라우드 FinOps 리드)", domain.RoleGuestPanelist, "GPU 운영비와 엔지니어링 인건비를 포함한 실제 TCO", "클라우드 인프라 및 FinOps", "Operational TCO", "무료 가중치라는 말 뒤에는 GPU 가동률과 운영 인력의 숨은 비용이 있다", 65),
				makeParticipant("mod-bae", "배지훈 (모더레이터)", domain.RoleModerator, "성능·비용·주권 축의 균형 있는 검증", "기술 포럼 진행", "Synthesis & Balance", "벤치마크 점수 논쟁을 넘어 실제 배포 환경의 제약으로 대화를 유도", 40),
			},
			[]domain.QaBoardItem{
				{
					ID: "qa-oss-1", Kind: domain.QuestionDeeper,
					Prompt:  "증류(distillation) 규제가 강화될 경우 오픈소스 생태계는 독자적으로 프론티어 추론 능력을 유지할 수 있을까요?",
					Upvotes: 12, Status: domain.QaStatusOpen,
				},
				{
					ID: "qa-oss-2", Kind: domain.QuestionFollowUp,
					Prompt:  "월간 API 비용이 얼마를 넘어가야 자체 GPU 클러스터 운영이 실제로 이득이 되나요?",
					Upvotes: 17, Status: domain.QaStatusOpen,
					Contributions: []domain.AudienceContribution{
						{ID: "contrib-oss-1", AuthorID: "aud-2", Kind: domain.ContributionHeuristic, Body: "저희 팀은 월 API 비용 3만 달러 미만에서는 자체 호스팅 인건비를 회수하지 못했습니다."},
					},
				},
			},
		),
		makePreset(
			"ai-eng-future",
			"AI 코딩 에이전트 시대의 엔지니어링",
			"AI 코딩 에이전트 시대, 소프트웨어 엔지니어의 핵심 경쟁력은?",
			"코드 작성 비용이 급락하는 환경에서 엔지니어의 가치가 구현 속도에서 문제 정의, 아키텍처 경계, 검증, 운영 책임으로 어떻게 이동하는지 논의합니다.",
			domain.VenueTwilightStudio,
			[]string{
				"구현 속도·생산성 vs 시스템 안정성·유지보수 부채",
				"에이전트 오케스트레이션 역량 vs 저수준 CS 기초 체력",
				"소수 시니어 집중 구조 vs 주니어 성장 사다리 붕괴 위험",
			},
			[]string{
				"코드 생성이 자동화될 때, 엔지니어가 끝까지 책임져야 할 의사결정 경계는 어디인가?",
				"AI가 만든 대규모 코드베이스에서 검증과 디버깅 역량은 어떻게 길러야 하는가?",
				"주니어 개발자 채용이 줄어들 때 5년 뒤 시니어 파이프라인은 어떻게 유지할 수 있는가?",
			},
			[]string{
				"도구 찬양이나 공포 마케팅 대신 실제 장애 사례, 코드 리뷰 비용, 온보딩 경험을 근거로 삼는다.",
				"시니어뿐 아니라 주니어 엔지니어의 성장 경로에 미치는 영향까지 반드시 다룬다.",
			},
			[]domain.Participant{
				makeParticipant("keynote-oh", "오세훈 (기조연설자)", domain.RoleKeynoteSpeaker, "구현의 상품화와 엔지니어링 책임의 재정의", "소프트웨어 공학 및 조직", "Engineering Evolution", "타이핑 비용의 하락이 오히려 설계·검증의 가치를 극대화한다는 관점 제시", 32),
				makeParticipant("presenter-kwon", "권나연 (AI-네이티브 테크리드)", domain.RolePresenter, "에이전트 오케스트레이션과 고속 실험 문화", "에이전트 워크플로우 개발", "Agentic Leverage", "직접 코드를 치는 시간보다 명확한 명세와 에이전트 조율 능력이 10배 차이를 만든다", 80),
				makeParticipant("presenter-song", "송민재 (시스템 아키텍트)", domain.RolePresenter, "장애 복구, 경계 설계, 보이지 않는 기술 부채", "분산 시스템 및 신뢰성", "Systems Rigor", "기초 체력이 없는 상태에서 AI에 의존하면 장애 원인을 못 찾는 치명적 부채가 쌓인다", 76),
				makeParticipant("guest-jang", "장하늘 (엔지니어링 디렉터)", domain.RoleGuestPanelist, "채용, 평가, 주니어 성장 사다리의 재설계", "엔지니어링 매니지먼트", "Talent & Organization", "주니어의 학습 기회를 없애면 조직 전체의 장기적 회복탄력성이 무너진다", 62),
				makeParticipant("mod-shin", "신유림 (모더레이터)", domain.RoleModerator, "생산성·안정성·인재 육성 간의 균형 조율", "개발자 생태계 및 진행", "Synthesis & Balance", "구현 vs 설계의 이분법을 넘어 실제 팀 운영 기준을 도출", 40),
			},
			[]domain.QaBoardItem{
				{
					ID: "qa-eng-1", Kind: domain.QuestionCounterOpinion,
					Prompt:  "AI가 코드를 빠르게 짜줄수록 코드 리뷰와 테스트 작성 병목이 더 커지는데, 진짜 생산성이 오른 게 맞나요?",
					Upvotes: 15, Status: domain.QaStatusOpen,
				},
				{
					ID: "qa-eng-2", Kind: domain.QuestionDeeper,
					Prompt:  "신입 엔지니어가 바닥부터 디버깅해 보지 않고도 시니어 수준의 설계 감각을 얻을 수 있을까요?",
					Upvotes: 11, Status: domain.QaStatusOpen,
				},
			},
		),
	}
}

// FindPreset returns the preset matching id, or false if none exists.
func FindPreset(id string) (Preset, bool) {
	needle := strings.TrimSpace(id)
	for _, p := range Presets() {
		if p.ID == needle {
			return p, true
		}
	}
	return Preset{}, false
}

// BuildLineupForTopic creates a diverse 5-character lineup for any custom topic
// so domain.ValidateLineupDiversity always passes.
func BuildLineupForTopic(topic string) []domain.Participant {
	t := strings.TrimSpace(topic)
	if t == "" {
		t = "핵심 기술 및 산업 쟁점"
	}
	return []domain.Participant{
		makeParticipant("keynote-custom", "한지우 (기조연설자)", domain.RoleKeynoteSpeaker, t+"의 구조적 배경과 핵심 긴장 축", "산업 전략 및 프레이밍", "Macro Framing", "주제의 핵심 가정과 상충 가치를 중립적으로 구조화", 35),
		makeParticipant("presenter-optimist", "서도현 (혁신 추진파)", domain.RolePresenter, t+"의 속도·효율·기회 측면", "제품 혁신 및 실행", "Speed & Disruption", "기존 관성보다 빠른 실험과 전환이 더 큰 가치를 만든다", 80),
		makeParticipant("presenter-skeptic", "민채린 (현장 검증파)", domain.RolePresenter, t+"의 운영 리스크와 지속 가능성", "시스템 운영 및 리스크", "Reliability & Risk", "운영 비용, 보안, 유지보수 부채를 통과하지 못한 변화는 오래가지 못한다", 72),
		makeParticipant("guest-analyst", "강태윤 (외부 시장 분석가)", domain.RoleGuestPanelist, t+"의 경제성과 이해관계자 역학", "시장 구조 및 경제성", "Economics & Incentives", "기술 우위보다 실제 인센티브와 유통 구조가 결과를 좌우한다", 66),
		makeParticipant("mod-custom", "윤서아 (모더레이터)", domain.RoleModerator, "쟁점 수렴 및 질의응답 진행", "포럼 진행 및 종합", "Synthesis & Balance", "상반된 근거를 나란히 놓고 검증 가능한 결론으로 정리", 40),
	}
}
