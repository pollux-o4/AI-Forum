package app

import (
	"context"
	"errors"
	"slices"
	"sync"
	"time"

	"ai-forum/internal/domain"
)

// stepPresentation lets one presenter speak. The drafts are written together without seeing each
// other, but the stage shows them one at a time so that each can be read (FORUM-001, FORUM-003).
func (o *Orchestrator) stepPresentation(ctx context.Context, snap domain.SessionSnapshot, phase domain.PhaseSpec) (domain.SessionSnapshot, error) {
	session := snap.Session
	presenters := presentersOf(session)
	if len(presenters) == 0 {
		return domain.SessionSnapshot{}, errors.New("no presenters available for presentation phase")
	}
	waiting := slices.DeleteFunc(presenters, func(p domain.Participant) bool {
		return slices.ContainsFunc(snap.StageEvents, func(ev domain.StageEvent) bool {
			return ev.PhaseID == phase.ID && ev.SpeakerID == p.ID && ev.SpeechAct == domain.ActPresent
		})
	})

	if len(waiting) > 0 {
		if err := o.draftPresentations(ctx, snap, phase, waiting); err != nil {
			return domain.SessionSnapshot{}, err
		}
		if err := o.present(ctx, session, phase, waiting[0]); err != nil {
			return domain.SessionSnapshot{}, err
		}
	}
	if len(waiting) <= 1 {
		rt := o.runtimeFor(session.ID)
		rt.mu.Lock()
		rt.phaseProduced[domain.ArtifactPresentationEvidence] = true
		rt.mu.Unlock()
		if err := o.advancePhaseLocked(ctx, &session, false); err != nil {
			return domain.SessionSnapshot{}, err
		}
	}
	return o.store.LoadSessionSnapshot(ctx, session.ID)
}

// presentersOf falls back to the guests, so a lineup without presenters still has this phase.
func presentersOf(session domain.ForumSession) []domain.Participant {
	for _, role := range []domain.ParticipantRole{domain.RolePresenter, domain.RoleGuestPanelist} {
		var found []domain.Participant
		for _, p := range session.Participants {
			if p.Role == role {
				found = append(found, p)
			}
		}
		if len(found) > 0 {
			return found
		}
	}
	return nil
}

func draftKey(phase domain.PhaseSpec, speaker domain.Participant) string {
	return phase.ID + "/" + speaker.ID
}

// draftPresentations writes every missing draft at once. Drafts that succeeded are kept, so a retry
// asks only the speakers that failed. rt.drafts is guarded by stepMu.
func (o *Orchestrator) draftPresentations(ctx context.Context, snap domain.SessionSnapshot, phase domain.PhaseSpec, speakers []domain.Participant) error {
	session, rt := snap.Session, o.runtimeFor(snap.Session.ID)
	turns, errs := make([]domain.SpeechTurn, len(speakers)), make([]error, len(speakers))
	var wg sync.WaitGroup
	for i, p := range speakers {
		if _, ready := rt.drafts[draftKey(phase, p)]; ready {
			continue
		}
		wg.Go(func() {
			// Blind parallel: RecentTurns is guaranteed nil by BuildTurnContext.
			req := BuildTurnContext(o.budget, session, phase, p, o.getOrCreateTurnState(session.ID, p.ID), snap.Frame, nil, nil, nil)
			if turns[i], errs[i] = o.generateTurnWithRetry(ctx, req); errs[i] == nil {
				turns[i].Act = domain.ActPresent
			}
		})
	}
	wg.Wait()
	for i, p := range speakers {
		if errs[i] == nil && turns[i].Act == domain.ActPresent {
			rt.drafts[draftKey(phase, p)] = turns[i]
		}
	}
	return errors.Join(errs...)
}

// present puts one draft on stage together with the evidence and issues it raised.
func (o *Orchestrator) present(ctx context.Context, session domain.ForumSession, phase domain.PhaseSpec, speaker domain.Participant) error {
	rt, key := o.runtimeFor(session.ID), draftKey(phase, speaker)
	turn := rt.drafts[key]
	if len(turn.Evidence) == 0 {
		turn.Evidence = []domain.Evidence{{ID: o.nextID("evd"), Summary: turn.Summary}}
	}
	if len(turn.NewIssues) == 0 {
		turn.NewIssues = []domain.Issue{{
			ID:          o.nextID("iss"),
			Title:       speaker.Subtopic,
			Description: turn.Summary,
			RaisedBy:    speaker.ID,
		}}
	}
	if err := o.store.SaveIssueSummary(ctx, domain.IssueSummary{
		// The same id on every try, so a retry after a failed append does not save it twice.
		ID:            "sum-" + session.ID + "-" + key,
		SessionID:     session.ID,
		SchemaVersion: domain.SchemaVersion,
		SpeakerID:     speaker.ID,
		Subtopic:      firstNonEmpty(speaker.Subtopic, session.Topic),
		Summary:       turn.Summary,
		Evidence:      turn.Evidence,
		Issues:        turn.NewIssues,
		CreatedAt:     time.Now().UTC(),
	}); err != nil {
		return err
	}
	if _, err := o.appendNextEvent(ctx, session, phase, turn); err != nil {
		return err
	}
	delete(rt.drafts, key)
	o.updateTurnState(session.ID, speaker.ID, turn.Summary, turn.Summary)
	return nil
}
