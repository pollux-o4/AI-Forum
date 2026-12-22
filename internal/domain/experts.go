package domain

// Expert is a way of looking at a decision. Each one is told what to defend and what to distrust.
type Expert struct {
	Lens  string `json:"lens"`
	Focus string `json:"focus"`
}

// Experts returns n perspectives, most broadly useful first, so a smaller panel still disagrees.
func Experts(n int) []Expert {
	all := []Expert{
		{Lens: "실제로 쓰는 사람", Focus: "일상에서 겪는 편리함과 불편을 본다. 숫자로만 좋은 안을 의심한다."},
		{Lens: "비용과 자원", Focus: "처음 드는 돈뿐 아니라 유지비, 시간, 포기하는 기회를 따진다. 공짜라는 말을 의심한다."},
		{Lens: "위험과 되돌리기", Focus: "최악의 경우와 되돌리는 비용을 본다. 한 번에 다 거는 안을 의심한다."},
		{Lens: "실행과 운영", Focus: "누가 언제 어떻게 해내는지, 반년 뒤에도 굴러가는지 본다. 실행 계획 없는 안을 의심한다."},
		{Lens: "장기 성장", Focus: "몇 년 뒤 선택지가 넓어지는지 본다. 당장의 안전만 좇는 안을 의심한다."},
		{Lens: "반대편", Focus: "모두가 당연하게 여기는 전제를 깨고, 아무도 말하지 않은 대안을 낸다."},
	}
	return all[:max(MinOptions, min(n, len(all)))]
}
