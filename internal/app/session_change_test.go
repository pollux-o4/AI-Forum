package app

import (
	"bytes"
	"context"
	"encoding/json"
	"maps"
	"testing"

	"ai-forum/internal/domain"
)

// A screen holds the first snapshot and lays every change over it. It must end up with exactly what is
// stored, whichever part a command touched, including lists that are edited in place.
func TestData001ChangesRebuildTheStoredSession(t *testing.T) {
	ctx := context.Background()
	store, sent := newMemStore(), &recordingBroadcaster{}
	orch := NewOrchestrator(store, &recordingDriver{}, nil, sent)
	defer orch.StopAutoLoops()
	snap, err := orch.CreateSession(ctx, CreateSessionInput{ID: "s-1", Topic: "바뀐 것만 보내기", Participants: testParticipants()})
	if err != nil {
		t.Fatal(err)
	}
	screen, err := fieldsOf(snap.Session)
	if err != nil {
		t.Fatal(err)
	}
	sent.msgs = nil

	command := func(iv domain.Intervention) func() error {
		return func() error { _, err := orch.ApplyIntervention(ctx, "s-1", iv); return err }
	}
	steps := []func() error{
		command(domain.Intervention{Kind: domain.InterventionAdjustTone, TargetID: "p-a", ToneOffset: 25}),
		command(domain.Intervention{Kind: domain.InterventionSummonGuest, Content: "비판"}),
		command(domain.Intervention{Kind: domain.InterventionInsertPhase}),
		command(domain.Intervention{Kind: domain.InterventionPause}),
		command(domain.Intervention{Kind: domain.InterventionResume}),
	}
	for range 20 { // to the end of the programme and past it, where the minutes are made
		steps = append(steps, func() error { _, err := orch.StepNext(ctx, "s-1"); return err })
	}
	const pauseStep = 3
	paused := 0
	for i, step := range steps {
		if err := step(); err != nil {
			break // the forum has ended
		}
		for _, m := range sent.msgs {
			if m.Type != domain.WsSessionUpdate {
				continue
			}
			raw, _ := json.Marshal(m.Payload)
			change := sessionFields{}
			if err := json.Unmarshal(raw, &change); err != nil {
				t.Fatal(err)
			}
			maps.Copy(screen, change)
			if i == pauseStep {
				paused = len(raw)
			}
		}
		sent.msgs = nil
		stored, err := store.GetSession(ctx, "s-1")
		if err != nil {
			t.Fatal(err)
		}
		want, _ := fieldsOf(stored)
		if !maps.EqualFunc(want, screen, func(a, b json.RawMessage) bool { return bytes.Equal(a, b) }) {
			t.Fatalf("%d번째: 화면과 저장된 상태가 다르다\n%s\n%s", i, screen, want)
		}
	}
	if paused == 0 || paused > 200 {
		t.Fatalf("멈춤 하나에 %dB를 보냈다", paused)
	}
	if final, _ := store.GetSession(ctx, "s-1"); final.Status != domain.StatusCompleted {
		t.Fatalf("끝까지 가지 못했다: %s", final.Status)
	}
}
