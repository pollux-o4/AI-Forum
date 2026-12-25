package app

import (
	"ai-forum/internal/domain"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"
)

func buildSpeech(s GuestSpeech, stage domain.Stage, speakerID string) (domain.SpeechTurn, error) {
	body := strings.TrimSpace(s.Body)
	if body == "" {
		return domain.SpeechTurn{}, errors.New("발언 내용(body)을 입력해 주세요")
	}
	if utf8.RuneCountInString(body) > guestBodyMaxRunes {
		return domain.SpeechTurn{}, fmt.Errorf("발언은 %d자 이하로 입력해 주세요", guestBodyMaxRunes)
	}
	summary := strings.TrimSpace(s.Summary)
	if summary == "" {
		summary = truncateChars(body, guestSummaryRunes-1)
	}
	turn := domain.SpeechTurn{
		SpeakerID: speakerID,
		Act:       speechActFor(s.Act, stage),
		Summary:   summary,
		Body:      body,
	}
	for _, text := range s.Evidence {
		if text = strings.TrimSpace(text); text != "" {
			turn.Evidence = append(turn.Evidence, domain.Evidence{ID: randomID("ev"), Summary: text})
		}
	}
	for _, title := range s.Issues {
		if title = strings.TrimSpace(title); title != "" {
			turn.NewIssues = append(turn.NewIssues, domain.Issue{ID: randomID("iss"), Title: title, RaisedBy: speakerID})
		}
	}
	return turn, nil
}

// speechActFor keeps a known act the guest chose and otherwise derives one from the stage.
func speechActFor(act string, stage domain.Stage) domain.SpeechAct {
	known := domain.SpeechAct(act)
	switch known {
	case domain.ActFrame, domain.ActPresent, domain.ActClaim, domain.ActRebuttal, domain.ActEvidence,
		domain.ActQuestion, domain.ActSynthesis, domain.ActConcession, domain.ActAnswer:
		return known
	}
	switch stage {
	case domain.StageKeynote:
		return domain.ActFrame
	case domain.StagePresentation:
		return domain.ActPresent
	case domain.StageQA:
		return domain.ActAnswer
	default:
		return domain.ActClaim
	}
}

// withoutThoughts copies the turns so that other speakers' inner thoughts never reach a guest.
func withoutThoughts(turns []domain.SpeechTurn) []domain.SpeechTurn {
	if turns == nil {
		return nil
	}
	out := make([]domain.SpeechTurn, len(turns))
	for i, t := range turns {
		t.InnerThought = ""
		out[i] = t
	}
	return out
}
