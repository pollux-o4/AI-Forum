package app

import (
	"context"
	"errors"
	"strings"
	"time"

	"ai-forum/internal/domain"
)

func (o *Orchestrator) stepKeynote(ctx context.Context, snap domain.SessionSnapshot, phase domain.PhaseSpec) (domain.SessionSnapshot, error) {
	req := o.keynoteTurn(snap, phase)
	turn := domain.SpeechTurn{SpeakerID: req.Speaker.ID, Act: domain.ActFrame}
	if snap.Frame != nil {
		turn.Summary, turn.Body = opening(*snap.Frame)
	} else {
		var err error
		if turn, err = o.speech(ctx, req); err != nil {
			return domain.SessionSnapshot{}, err
		}
		framedBy := domain.FrameByModeratorAI
		if req.Speaker.Role == domain.RoleKeynoteSpeaker {
			framedBy = domain.FrameByKeynoteSpeaker
		}
		frame := domain.DiscussionFrame{
			ID:            o.nextID("frame"),
			SessionID:     snap.Session.ID,
			SchemaVersion: domain.SchemaVersion,
			FramedBy:      framedBy,
			CoreQuestions: []string{snap.Session.Topic},
			ScopeAndRules: []string{"근거를 들어 말한다", "서로의 관점을 존중한다"},
			Subtopics:     []string{turn.Summary},
			CreatedAt:     time.Now().UTC(),
		}
		if err := o.store.SaveDiscussionFrame(ctx, frame); err != nil {
			return domain.SessionSnapshot{}, err
		}
		snap.Frame = &frame
	}
	if _, err := o.appendNextEvent(ctx, snap, phase, turn); err != nil {
		return domain.SessionSnapshot{}, err
	}
	return o.closePhase(ctx, snap)
}

// opening introduces a forum whose questions are already set, by its user or by the forum before it.
func opening(frame domain.DiscussionFrame) (summary, body string) {
	questions := strings.Join(frame.CoreQuestions, " / ")
	last := frame.Carried
	if last == nil {
		return questions, "오늘은 이 질문들을 함께 풀어 보겠습니다. " + strings.Join(frame.CoreQuestions, " ")
	}
	said := []string{"지난 포럼에 이어서 이야기하겠습니다."}
	if last.Chosen != "" {
		said = append(said, "지난 추천안은 “"+last.Chosen+"”였습니다.")
	}
	if last.Outcome != "" {
		said = append(said, "그 뒤에 이런 소식이 있었습니다. “"+last.Outcome+"”")
	}
	var left []string
	for _, p := range last.Points {
		if p.Status != domain.PointSettled && len(left) < 2 {
			left = append(left, "“"+p.Title+"”")
		}
	}
	if len(left) > 0 {
		said = append(said, "오늘은 남은 쟁점 "+strings.Join(left, ", ")+"부터 보겠습니다.")
	}
	return questions, strings.Join(said, " ")
}

// stepPresentation lets one presenter speak. The round is written at once, without seeing each other,
// but the stage shows one at a time so that each can be read (FORUM-001, FORUM-003).
func (o *Orchestrator) stepPresentation(ctx context.Context, snap domain.SessionSnapshot, phase domain.PhaseSpec) (domain.SessionSnapshot, error) {
	if len(presentersOf(snap.Session)) == 0 {
		return domain.SessionSnapshot{}, errors.New("no presenters available for presentation phase")
	}
	turns, err := o.nextTurns(snap, nil)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	if len(turns) > 0 {
		o.writeAhead(o.runtimeFor(snap.Session.ID), turns)
		if err := o.play(ctx, snap, phase, turns[0]); err != nil {
			return domain.SessionSnapshot{}, err
		}
	}
	if len(turns) <= 1 {
		return o.closePhase(ctx, snap)
	}
	return o.store.LoadSessionSnapshot(ctx, snap.Session.ID)
}

func (o *Orchestrator) stepPanel(ctx context.Context, snap domain.SessionSnapshot, phase domain.PhaseSpec) (domain.SessionSnapshot, error) {
	req, err := o.panelTurn(snap, phase)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	if err := o.play(ctx, snap, phase, req); err != nil {
		return domain.SessionSnapshot{}, err
	}
	return o.closePanelIfOver(ctx, snap, phase)
}

func (o *Orchestrator) closePanelIfOver(ctx context.Context, before domain.SessionSnapshot, phase domain.PhaseSpec) (domain.SessionSnapshot, error) {
	snap, err := o.store.LoadSessionSnapshot(ctx, before.Session.ID)
	if err != nil || phase.Stage != domain.StagePanel || !panelOver(snap, phase) {
		return snap, err
	}
	return o.closePhase(ctx, before)
}

func (o *Orchestrator) stepQA(ctx context.Context, snap domain.SessionSnapshot, phase domain.PhaseSpec) (domain.SessionSnapshot, error) {
	target := nextQuestion(snap.QaItems)
	if target == nil {
		return o.closePhase(ctx, snap)
	}
	if err := o.speakAnswer(ctx, snap, phase, *target, answerSpeaker(snap.Session.Participants)); err != nil {
		return domain.SessionSnapshot{}, err
	}
	after, err := o.store.LoadSessionSnapshot(ctx, snap.Session.ID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	// Paused while answering the last question: closing the forum waits for the resume.
	if after.Session.Status == domain.StatusPaused || nextQuestion(after.QaItems) != nil {
		return after, nil
	}
	return o.closePhase(ctx, after)
}

// closePhase goes on to the next phase, or ends the forum after the last one. It does nothing when the
// user already moved on while the speech was being written.
func (o *Orchestrator) closePhase(ctx context.Context, before domain.SessionSnapshot) (domain.SessionSnapshot, error) {
	snap, err := o.store.LoadSessionSnapshot(ctx, before.Session.ID)
	at := before.Session.CurrentPhaseIndex
	if err != nil || snap.Session.CurrentPhaseIndex != at {
		return snap, err
	}
	if at+1 >= len(snap.Session.Blueprint.Phases) {
		if snap.Session.Status == domain.StatusPaused {
			return snap, nil
		}
		return o.finalizeSession(ctx, snap)
	}
	phase := snap.Session.Blueprint.Phases[at]
	if err := o.advancePhase(ctx, &snap.Session, map[domain.ArtifactKey]bool{phase.RequiredArtifact: true}); err != nil {
		return domain.SessionSnapshot{}, err
	}
	return o.store.LoadSessionSnapshot(ctx, before.Session.ID)
}
