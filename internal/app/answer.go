package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"time"
)

// ErrQuestionClosed reports a request to answer a question that was already answered or merged.
var ErrQuestionClosed = errors.New("이미 처리된 질문입니다.")

func answerSpeaker(participants []domain.Participant) domain.Participant {
	return findSpeakerByRoles(participants, domain.RolePresenter, domain.RoleGuestPanelist, domain.RoleModerator)
}

// RequestAnswer has a speaker answer one question now, whatever the current phase (FORUM-002).
// An empty speakerID lets the forum choose who answers.
func (o *Orchestrator) RequestAnswer(ctx context.Context, sessionID, qaItemID, speakerID string) (domain.QaBoardItem, error) {
	if err := o.ensureStore(); err != nil {
		return domain.QaBoardItem{}, err
	}
	rt := o.runtimeFor(sessionID)
	rt.stepMu.Lock()
	defer rt.stepMu.Unlock()

	target, err := o.store.GetQaItem(ctx, sessionID, qaItemID)
	if err != nil {
		return domain.QaBoardItem{}, err
	}
	if target.Status == domain.QaStatusAnswered || target.Status == domain.QaStatusMerged {
		return domain.QaBoardItem{}, ErrQuestionClosed
	}
	snap, err := o.store.LoadSessionSnapshot(ctx, sessionID)
	if err != nil {
		return domain.QaBoardItem{}, err
	}
	if snap.Session, err = o.admit(ctx, snap); err != nil {
		return domain.QaBoardItem{}, err
	}
	phase, err := currentPhase(snap.Session)
	if err != nil {
		return domain.QaBoardItem{}, err
	}
	speaker := answerSpeaker(snap.Session.Participants)
	if speakerID != "" {
		chosen, ok := findParticipantByID(snap.Session.Participants, speakerID)
		if !ok {
			return domain.QaBoardItem{}, errors.New("invalid speaker_id: " + speakerID)
		}
		speaker = chosen
	}
	if err := o.speakAnswer(ctx, snap, phase, target, speaker); err != nil {
		return domain.QaBoardItem{}, err
	}
	return o.store.GetQaItem(ctx, sessionID, qaItemID)
}

// speakAnswer generates the speaker's answer, attaches it to the question and puts it on stage.
// The caller holds stepMu, so only one turn is ever being generated per session.
func (o *Orchestrator) speakAnswer(ctx context.Context, snap domain.SessionSnapshot, phase domain.PhaseSpec, target domain.QaBoardItem, speaker domain.Participant) error {
	session := snap.Session
	asked := phase
	asked.Stage, asked.ExecutionMode = domain.StageQA, domain.ExecInteractiveBoard
	question := &domain.Intervention{
		ID:            o.nextID("qa-iv"),
		SessionID:     session.ID,
		SchemaVersion: domain.SchemaVersion,
		Kind:          domain.InterventionSelectSpeaker,
		TargetID:      speaker.ID,
		Content:       target.Prompt,
		Timestamp:     time.Now().UTC(),
	}
	req := BuildTurnContextWithBudget(o.budget, session, asked, speaker, o.getOrCreateTurnState(session.ID, speaker.ID), snap.Frame, snap.IssueSummaries, snap.StageEvents, question)
	turn, err := o.generateTurnWithRetry(ctx, req)
	if err != nil {
		return err
	}
	if turn.Act == "" {
		turn.Act = domain.ActAnswer
	}
	refs := make([]string, 0, len(target.Contributions))
	for _, c := range target.Contributions {
		refs = append(refs, c.ID)
	}
	answer := domain.HigherOrderAnswer{
		SpeakerID:               speaker.ID,
		ConventionAudit:         turn.Summary,
		TradeoffAnalysis:        firstNonEmpty(turn.InnerThought, "청중 경험·대안과 핵심 근거의 트레이드오프 검토"),
		ElevatedSynthesis:       turn.Body,
		ReferencedContributions: refs,
	}
	// The board may have changed while the driver was speaking: answer the current item, not the
	// one read before the turn, and leave it alone if the audience has since merged or moved it.
	if _, err := o.mutateQaItem(ctx, session.ID, target.ID, func(item *domain.QaBoardItem) error {
		if item.Status != target.Status {
			return nil
		}
		return attachAnswer(item, answer)
	}); err != nil {
		return err
	}
	if _, err := o.appendNextEvent(ctx, session, phase, turn); err != nil {
		return err
	}
	o.updateTurnState(session.ID, speaker.ID, turn.Summary, turn.Summary)
	return nil
}
