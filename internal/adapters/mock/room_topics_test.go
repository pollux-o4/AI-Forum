package mock

import (
	"context"
	"slices"
	"testing"

	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

// 검증: FORUM-008. 모든 추천 주제와 일반 주제에서 의견→반론→답변→정리가 통과하고 추천안이 하나로 정해진다.
func Test_forum_008_examples_fit_the_topic(t *testing.T) {
	starters := RoomStarters()
	cases := append(slices.Clone(starters), "어디로 갈까?")
	player := RoomPlayer{}
	kinds := map[domain.DutyKind]domain.PostKind{
		domain.DutyOpinion:  domain.PostOpinion,
		domain.DutyRebut:    domain.PostRebut,
		domain.DutyReply:    domain.PostReply,
		domain.DutyOrganize: domain.PostBrief,
	}

	for _, topic := range cases {
		t.Run(topic, func(t *testing.T) {
			if slices.Contains(starters, topic) {
				if _, ok := roomTopics[topic]; !ok {
					t.Fatalf("RoomStarters 주제 %q 의 자료가 없다", topic)
				}
			}
			var state domain.RoomState
			for _, p := range []domain.Post{
				{Seq: 1, Kind: domain.PostJoin, AI: &domain.RoomAI{ID: "ai-1", Name: "차분이"}},
				{Seq: 2, Kind: domain.PostJoin, AI: &domain.RoomAI{ID: "ai-2", Name: exampleRebutter}},
				{Seq: 3, Kind: domain.PostAsk, Body: topic},
			} {
				if err := state.Apply(p); err != nil {
					t.Fatal(err)
				}
			}
			opinions := map[string]bool{}
			var draft domain.DecisionDraft
			for seq := int64(4); state.Asks[0].Stage != domain.AskChoose; seq++ {
				acted := false
				for _, ai := range state.AIs {
					b := state.Briefing(ai.ID, nil, state.At)
					if len(b.Todo) == 0 {
						continue
					}
					sub, err := player.Play(context.Background(), app.RoomTurn{Briefing: b})
					if err != nil {
						t.Fatal(err)
					}
					d, ok := domain.ParseDutyID(b.Todo[0].ID)
					if !ok {
						t.Fatalf("invalid duty id: %s", b.Todo[0].ID)
					}
					if d.Kind == domain.DutyOpinion {
						if opinions[sub.Gist] {
							t.Fatalf("의견이 겹친다: %q", sub.Gist)
						}
						opinions[sub.Gist] = true
					}
					if d.Kind == domain.DutyOrganize && sub.Brief != nil {
						draft = sub.Brief.DecisionDraft
					}
					on := sub.On
					if d.Kind == domain.DutyReply {
						on = d.Point
					}
					if err := state.Apply(domain.Post{
						Seq: seq, Kind: kinds[d.Kind], From: ai.ID, Ask: d.Ask, On: on,
						Gist: sub.Gist, Pass: sub.Pass, Brief: sub.Brief,
					}); err != nil {
						t.Fatal(err)
					}
					acted = true
					break
				}
				if !acted {
					t.Fatalf("토의가 %s 단계에서 멈췄다", state.Asks[0].Stage)
				}
			}
			ask := state.Asks[0]
			if len(ask.Points) != 1 || ask.Points[0].Status != domain.PointSettled {
				t.Fatalf("쟁점 상태가 기대와 다르다: %+v", ask.Points)
			}
			dec, err := domain.Decide(topic, draft)
			if err != nil {
				t.Fatalf("domain.Decide 실패: %v", err)
			}
			if dec.RecommendedID == "" || len(dec.TiedIDs) != 0 {
				t.Fatalf("추천안이 하나로 정해지지 않았다: recommended=%q tied=%v", dec.RecommendedID, dec.TiedIDs)
			}
		})
	}
}
