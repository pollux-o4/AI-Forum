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
	choices       choices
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
	ways choices,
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
		choices:     ways,
	}
}

// Presets returns the curated topics: decisions an ordinary household faces, not an industry's.
func Presets() []Preset {
	return []Preset{jobChange(), firstCar(), parentsTrip()}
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

// BuildLineupForTopic seats five speakers who disagree on what matters, whatever the topic is,
// so domain.ValidateLineupDiversity always passes.
func BuildLineupForTopic(_ string) []domain.Participant {
	return []domain.Participant{
		makeParticipant("keynote-custom", "한지우 (여는 사람)", domain.RoleKeynoteSpeaker, "무엇을 정해야 하는지", "생각 정리", "전체 그림", "무엇을 얻고 무엇을 내려놓는지부터 나란히 봐야 한다", 35),
		makeParticipant("presenter-optimist", "서도현 (해 보자는 사람)", domain.RolePresenter, "지금 해 보면 얻는 것", "실행과 도전", "기회와 속도", "망설이는 시간보다 작게라도 해 보는 편이 많이 알려 준다", 80),
		makeParticipant("presenter-skeptic", "민채린 (꼼꼼히 따지는 사람)", domain.RolePresenter, "나중에 드러날 부담", "위험 점검", "안전과 지속", "시작보다 계속할 수 있는지가 더 중요하다", 72),
		makeParticipant("guest-analyst", "강태윤 (돈을 보는 사람)", domain.RoleGuestPanelist, "드는 돈과 시간", "생활 경제", "돈과 시간", "들어갈 돈과 시간을 끝까지 적어 봐야 진짜 값이 보인다", 66),
		makeParticipant("mod-custom", "윤서아 (사회자)", domain.RoleModerator, "의견을 모으는 일", "진행", "균형", "서로 다른 근거를 나란히 놓으면 고를 수 있다", 40),
	}
}
