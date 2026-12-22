package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"testing"
	"time"
)

func TestMergeQaItemsPublishesTargetThenSource(t *testing.T) {
	ctx := context.Background()
	store := newMemStore()
	bc := &recordingBroadcaster{}
	o := NewOrchestrator(store, newBlockingDriver(), nil, bc)
	snap, err := o.CreateSession(ctx, CreateSessionInput{
		ID:           "s-merge",
		Topic:        "merge test",
		Participants: testParticipants(),
	})
	if err != nil {
		t.Fatalf("CreateSession: %v", err)
	}

	target, err := o.SubmitQaItem(ctx, snap.Session.ID, domain.QaBoardItem{
		ID: "qa-target", Kind: domain.QuestionDeeper, Prompt: "target",
	})
	if err != nil {
		t.Fatalf("SubmitQaItem target: %v", err)
	}
	source, err := o.SubmitQaItem(ctx, snap.Session.ID, domain.QaBoardItem{
		ID: "qa-source", Kind: domain.QuestionDeeper, Prompt: "source",
	})
	if err != nil {
		t.Fatalf("SubmitQaItem source: %v", err)
	}

	before := len(bc.qaUpdates())
	if _, err := o.MergeQaItems(ctx, snap.Session.ID, target.ID, source.ID); err != nil {
		t.Fatalf("MergeQaItems: %v", err)
	}
	updates := bc.qaUpdates()[before:]
	if len(updates) != 2 {
		t.Fatalf("expected 2 WsQaUpdate events, got %d", len(updates))
	}
	if updates[0].ID != target.ID || updates[1].ID != source.ID {
		t.Fatalf("expected target then source, got %s then %s", updates[0].ID, updates[1].ID)
	}
	if updates[1].Status != domain.QaStatusMerged {
		t.Fatalf("expected source status merged, got %s", updates[1].Status)
	}
}

func TestPhaseBoundsAndEmptyPanelErrors(t *testing.T) {
	ctx := context.Background()
	store := newMemStore()
	o := NewOrchestrator(store, newBlockingDriver(), nil, nil)
	snap, err := o.CreateSession(ctx, CreateSessionInput{
		ID:           "s-bounds",
		Topic:        "bounds test",
		Participants: testParticipants(),
	})
	if err != nil {
		t.Fatalf("CreateSession: %v", err)
	}

	sess := snap.Session
	sess.CurrentPhaseIndex = 99
	if err := store.SaveSession(ctx, sess); err != nil {
		t.Fatalf("SaveSession: %v", err)
	}
	if _, err := o.StepNext(ctx, sess.ID); err == nil {
		t.Fatalf("expected error for out-of-bounds CurrentPhaseIndex")
	}

	sess.CurrentPhaseIndex = 0
	sess.Participants = nil
	if err := store.SaveSession(ctx, sess); err != nil {
		t.Fatalf("SaveSession: %v", err)
	}
	if _, err := o.stepPanel(ctx, domain.SessionSnapshot{Session: sess}, sess.Blueprint.Phases[0]); err == nil {
		t.Fatalf("expected error for empty panel participants")
	}
}

// lockProbe fails the test when Q&A state is read or written outside the session's Q&A lock:
// that is the only way an answer and a vote arriving together can overwrite each other.
type lockProbe struct {
	*memStore
	t  *testing.T
	rt *sessionRuntime
}

func (p *lockProbe) check(op string) {
	if p.rt != nil && p.rt.qaMu.TryLock() {
		p.rt.qaMu.Unlock()
		p.t.Errorf("%s ran without holding the Q&A lock", op)
	}
}

func (p *lockProbe) GetQaItem(ctx context.Context, sessionID, id string) (domain.QaBoardItem, error) {
	p.check("GetQaItem")
	return p.memStore.GetQaItem(ctx, sessionID, id)
}

func (p *lockProbe) SaveQaItems(ctx context.Context, items ...domain.QaBoardItem) error {
	p.check("SaveQaItems")
	return p.memStore.SaveQaItems(ctx, items...)
}

func (p *lockProbe) RecordQaUpvote(ctx context.Context, rec domain.QaUpvoteRecord) (int, error) {
	p.check("RecordQaUpvote")
	return p.memStore.RecordQaUpvote(ctx, rec)
}

func (p *lockProbe) AddQaContribution(ctx context.Context, sessionID, id string, c domain.AudienceContribution) error {
	p.check("AddQaContribution")
	return p.memStore.AddQaContribution(ctx, sessionID, id, c)
}

func Test_forum_002_every_board_change_holds_the_qa_lock(t *testing.T) {
	ctx := context.Background()
	probe := &lockProbe{memStore: newMemStore(), t: t}
	o := NewOrchestrator(probe, &recordingDriver{}, nil, nil)
	if _, err := o.CreateSession(ctx, CreateSessionInput{ID: "s", Topic: "잠금", Participants: testParticipants()}); err != nil {
		t.Fatal(err)
	}
	probe.rt = o.runtimeFor("s")
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	for _, id := range []string{"a", "b"} {
		_, err := o.SubmitQaItem(ctx, "s", domain.QaBoardItem{ID: id, Kind: domain.QuestionDeeper, Prompt: id})
		must(err)
	}
	_, err := o.UpvoteQaItem(ctx, "s", "a", "v", 1)
	must(err)
	_, err = o.AddQaContribution(ctx, "s", "a", domain.AudienceContribution{ID: "c", AuthorID: "v", Kind: domain.ContributionBelief, Body: "c"})
	must(err)
	_, err = o.MergeQaItems(ctx, "s", "b", "a")
	must(err)
	_, err = o.DeferQaItem(ctx, "s", "b")
	must(err)
	_, err = o.AnswerQaItem(ctx, "s", "b", domain.HigherOrderAnswer{SpeakerID: "p-a", ElevatedSynthesis: "답"})
	must(err)
}

func Test_forum_003_failed_turn_keeps_the_nomination(t *testing.T) {
	ctx := context.Background()
	for _, stage := range []domain.Stage{domain.StageKeynote, domain.StagePanel} {
		t.Run(string(stage), func(t *testing.T) {
			broken := true
			driver := &recordingDriver{fn: func(req domain.TurnContext) (domain.SpeechTurn, error) {
				if broken {
					return domain.SpeechTurn{}, errors.New("driver down")
				}
				return domain.SpeechTurn{SpeakerID: req.Speaker.ID, Act: domain.ActClaim, Summary: "s", Body: "b"}, nil
			}}
			store := newMemStore()
			o := NewOrchestrator(store, driver, nil, nil)
			snap, err := o.CreateSession(ctx, CreateSessionInput{ID: "s", Topic: "지목", Participants: testParticipants()})
			if err != nil {
				t.Fatal(err)
			}
			for i, phase := range snap.Session.Blueprint.Phases {
				if phase.Stage == stage {
					snap.Session.CurrentPhaseIndex, snap.Session.CurrentStage = i, stage
				}
			}
			if err := store.SaveSession(ctx, snap.Session); err != nil {
				t.Fatal(err)
			}
			if _, err := o.ApplyIntervention(ctx, "s", domain.Intervention{Kind: domain.InterventionSelectSpeaker, TargetID: "p-b"}); err != nil {
				t.Fatal(err)
			}
			if _, err := o.StepNext(ctx, "s"); err == nil {
				t.Fatal("expected the driver error")
			}
			broken = false
			snap, err = o.StepNext(ctx, "s")
			if err != nil {
				t.Fatal(err)
			}
			if got := snap.StageEvents[len(snap.StageEvents)-1].SpeakerID; got != "p-b" {
				t.Fatalf("speaker after retry = %s, want the nominated p-b", got)
			}
		})
	}
}

func Test_data_001_session_version_grows_even_when_the_clock_goes_back(t *testing.T) {
	ahead := time.Now().UTC().Add(time.Hour)
	if got := nextVersion(ahead); !got.After(ahead) {
		t.Fatalf("version went back: %v -> %v", ahead, got)
	}
}
