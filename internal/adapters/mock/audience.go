package mock

import "ai-forum/internal/domain"

// Audience provides scripted audience questions for demo forums when QA starts.
type Audience struct{}

// Questions returns preset questions for a known topic, or two generic everyday questions otherwise.
func (Audience) Questions(topic string) []domain.QaBoardItem {
	for _, p := range Presets() {
		if p.Topic == topic {
			return p.seedQaItems
		}
	}
	return []domain.QaBoardItem{
		audienceQuestion("qa-gen-1", domain.QuestionCounterOpinion, "되돌리기 어려운 부분은 무엇이고, 먼저 확인할 방법이 있을까요?", 12,
			domain.AudienceContribution{ID: "contrib-gen-1", AuthorID: "aud-1", Kind: domain.ContributionExperience, Body: "저도 비슷하게 고민하다가 작게 먼저 해 보고 나서야 감이 왔어요."}),
		audienceQuestion("qa-gen-2", domain.QuestionDeeper, "지금 당장 정해야 하는 일인지, 조금 미뤄도 괜찮은 일인지 궁금합니다.", 8),
	}
}
