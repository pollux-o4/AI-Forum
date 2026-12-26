package app

import (
	"context"
	"errors"
	"strings"

	"ai-forum/internal/domain"
)

// errNoCrew is shown when no AI of this PC can answer.
const errNoCrew = domain.RoomError("지금 답할 수 있는 AI가 없어요. PC에서 로그인하거나 내 AI를 연결해 주세요")

// Begin opens a room for one question and asks it at once (FORUM-014), also to the owner's own AIs
// named in guests (FORUM-015). The user called the one in to. It leaves nothing behind when the question cannot be asked.
func (r *Rooms) Begin(ctx context.Context, ownerID, question, to string, guests ...string) (domain.Room, error) {
	var crew []domain.RoomAI
	if r.mates != nil {
		crew = r.mates.Crew(ctx)
	}
	if len(crew)+len(guests) == 0 {
		return domain.Room{}, errNoCrew
	}
	question = strings.TrimSpace(question)
	if question == "" {
		return domain.Room{}, domain.RoomError("요청 내용을 입력해 주세요")
	}
	room, err := r.Create(ctx, ownerID, roomTitleFrom(question))
	if err != nil {
		return domain.Room{}, err
	}
	_, err = r.change(ctx, ownerID, room.ID, func(l *liveRoom) error {
		for i := range crew {
			if err := r.seat(ctx, l, &crew[i], domain.Companion{}); err != nil {
				return err
			}
		}
		p := domain.Post{Kind: domain.PostAsk, From: domain.FromUser, Body: question}
		for _, id := range guests {
			ai, err := r.bring(ctx, l, id)
			if err != nil {
				return err
			}
			if id == to {
				p.To = ai.ID
			}
		}
		p, err := r.hosted(ctx, l, p)
		if err != nil {
			return err
		}
		return r.commit(ctx, l, p)
	})
	if err != nil {
		return domain.Room{}, errors.Join(err, r.Delete(context.WithoutCancel(ctx), ownerID, room.ID))
	}
	return room, nil
}

// roomTitleFrom names a room after the first sentence: conditions that follow do not help to find it again.
func roomTitleFrom(question string) string {
	line, _, _ := strings.Cut(question, "\n")
	for i := range len(line) - 1 {
		if strings.IndexByte(".?!", line[i]) >= 0 && line[i+1] == ' ' {
			line = line[:i+1]
			break
		}
	}
	if short := strings.TrimRight(line, ". "); short != "" {
		line = short
	}
	return clip(line, roomTitleMaxRunes)
}
