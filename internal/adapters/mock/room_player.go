package mock

import (
	"context"
	"time"

	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

// RoomPlayer plays the example AIs of a room with fixed lines, so a visitor can watch a whole round
// before connecting an AI. Nothing it says pretends to be real work (ADR-0017).
type RoomPlayer struct {
	Pace time.Duration // a pause before each answer, so that a visitor can follow
}

var _ app.RoomPlayer = RoomPlayer{}

// exampleRebutter disagrees once, so that a visitor sees a point being settled.
const exampleRebutter = "번쩍이"

// Plays implements app.RoomPlayer.
func (RoomPlayer) Plays(appName string) bool { return appName == app.ExampleApp }

// Play implements app.RoomPlayer.
func (p RoomPlayer) Play(ctx context.Context, turn app.RoomTurn) (app.Submission, error) {
	select {
	case <-ctx.Done():
		return app.Submission{}, ctx.Err()
	case <-time.After(p.Pace):
	}
	b := turn.Briefing
	task := b.Todo[0]
	topic := findRoomTopic(task.UserSays)
	switch task.Do {
	case domain.DutyOpinion:
		if b.You == exampleRebutter {
			return app.Submission{Gist: topic.spark}, nil
		}
		return app.Submission{Gist: topic.calm}, nil
	case domain.DutyRebut:
		if b.You == exampleRebutter && len(task.Others) > 0 {
			return app.Submission{On: task.Others[0].Post, Gist: topic.rebut}, nil
		}
		return app.Submission{Pass: true}, nil
	case domain.DutyReply:
		return app.Submission{Pass: true, Gist: topic.reply}, nil
	case domain.DutyOrganize:
		return app.Submission{Gist: "두 의견을 표로 비교했어요.", Brief: topic.brief(task.AIs)}, nil
	default:
		return app.Submission{
			Gist:     topic.jobReport(task),
			Evidence: []string{"예시 결과"},
		}, nil
	}
}
