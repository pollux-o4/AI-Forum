package app

import (
	"context"
	"math/rand/v2"
	"testing"

	"ai-forum/internal/domain"
)

// TestForum003MixedInterventionsAndStepsKeepSequenceAndState verifies that mixing
// interventions and turns in random orders keeps event sequence numbers gapless
// and never loses guest summons, phase insertions, or pauses.
func TestForum003MixedInterventionsAndStepsKeepSequenceAndState(t *testing.T) {
	rng := rand.New(rand.NewPCG(20260405, 5))
	ctx := context.Background()

	for trial := range 15 {
		store := newMemStore()
		bc := &recordingBroadcaster{}
		orch := NewOrchestrator(store, &recordingDriver{}, nil, bc)
		defer orch.StopAutoLoops()

		snap, err := orch.CreateSession(ctx, CreateSessionInput{
			ID:           "s-prop",
			Topic:        "성질 검증",
			Participants: testParticipants(),
		})
		if err != nil {
			t.Fatal(err)
		}
		wantGuests := len(snap.Session.Participants)
		wantPhases := len(snap.Session.Blueprint.Phases)

		for range 25 {
			switch rng.IntN(7) {
			case 0:
				_, _ = orch.ApplyIntervention(ctx, "s-prop", domain.Intervention{Kind: domain.InterventionPause})
				if got, _ := store.GetSession(ctx, "s-prop"); got.Status == domain.StatusRunning {
					t.Fatalf("trial %d: pause did not take effect", trial)
				}
			case 1:
				_, _ = orch.ApplyIntervention(ctx, "s-prop", domain.Intervention{Kind: domain.InterventionResume})
			case 2:
				if _, err := orch.ApplyIntervention(ctx, "s-prop", domain.Intervention{
					Kind: domain.InterventionSummonGuest, Content: "비판",
				}); err == nil {
					wantGuests++
				}
			case 3:
				if _, err := orch.ApplyIntervention(ctx, "s-prop", domain.Intervention{
					Kind: domain.InterventionInsertPhase,
				}); err == nil {
					wantPhases++
				}
			case 4:
				_, _ = orch.ApplyIntervention(ctx, "s-prop", domain.Intervention{
					Kind: domain.InterventionAdjustTone, TargetID: "p-a", ToneOffset: rng.IntN(40) - 20,
				})
			case 5:
				_, _ = orch.ApplyIntervention(ctx, "s-prop", domain.Intervention{
					Kind: domain.InterventionSelectSpeaker, TargetID: "p-b",
				})
			case 6:
				_, _ = orch.StepNext(ctx, "s-prop")
			}
		}

		final, err := orch.GetSnapshot(ctx, "s-prop")
		if err != nil {
			t.Fatal(err)
		}
		if len(final.Session.Participants) != wantGuests {
			t.Fatalf("trial %d: participants = %d, want %d", trial, len(final.Session.Participants), wantGuests)
		}
		if len(final.Session.Blueprint.Phases) != wantPhases {
			t.Fatalf("trial %d: phases = %d, want %d", trial, len(final.Session.Blueprint.Phases), wantPhases)
		}
		for i, ev := range final.StageEvents {
			if ev.Seq != int64(i+1) {
				t.Fatalf("trial %d: event[%d].Seq = %d, want %d", trial, i, ev.Seq, i+1)
			}
			if ev.SpeechAct == domain.ActRebuttal && ev.TargetID == ev.SpeakerID {
				t.Fatalf("trial %d: event[%d] self-rebuttal by %s", trial, i, ev.SpeakerID)
			}
		}
	}
}
