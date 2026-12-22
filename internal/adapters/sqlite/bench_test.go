package sqlite

import (
	"context"
	"fmt"
	"testing"
	"time"

	"ai-forum/internal/domain"
)

func openBenchStore(b *testing.B) *Store {
	b.Helper()
	store, err := Open(":memory:")
	if err != nil {
		b.Fatalf("Open: %v", err)
	}
	b.Cleanup(func() { _ = store.Close() })
	return store
}

func seedSnapshotBench(b *testing.B, store *Store, sessionID string) {
	b.Helper()
	ctx := context.Background()
	now := time.Date(2026, 12, 22, 12, 0, 0, 0, time.UTC)

	sess := sampleSession(now)
	sess.ID = sessionID
	if err := store.SaveSession(ctx, sess); err != nil {
		b.Fatalf("SaveSession: %v", err)
	}

	frame := sampleFrame(now.Add(time.Second))
	frame.ID = "frame-" + sessionID
	frame.SessionID = sessionID
	if err := store.SaveDiscussionFrame(ctx, frame); err != nil {
		b.Fatalf("SaveDiscussionFrame: %v", err)
	}

	for i := 1; i <= 200; i++ {
		ev := domain.StageEvent{
			ID:            fmt.Sprintf("evt-%s-%03d", sessionID, i),
			SessionID:     sessionID,
			SchemaVersion: domain.SchemaVersion,
			Seq:           int64(i),
			PhaseID:       "expert-presentations",
			Stage:         domain.StagePresentation,
			SpeakerID:     "p-1",
			SpeechAct:     domain.ActPresent,
			IssueID:       "iss-1",
			Summary:       fmt.Sprintf("summary %d", i),
			Body:          fmt.Sprintf("event body content %d", i),
			TokenCount:    64,
			Timestamp:     now.Add(time.Duration(i) * time.Second),
		}
		if err := store.AppendStageEvent(ctx, ev); err != nil {
			b.Fatalf("AppendStageEvent %d: %v", i, err)
		}
	}

	for i := 1; i <= 50; i++ {
		qaID := fmt.Sprintf("qa-%s-%02d", sessionID, i)
		ts := formatTime(now.Add(time.Duration(i) * time.Second))
		contribs := make([]domain.AudienceContribution, 3)
		for j := 1; j <= 3; j++ {
			contribs[j-1] = domain.AudienceContribution{
				ID:        fmt.Sprintf("%s-c-%d", qaID, j),
				AuthorID:  fmt.Sprintf("aud-%d", j),
				Kind:      domain.ContributionExperience,
				Body:      fmt.Sprintf("contribution %d for %s", j, qaID),
				CreatedAt: formatTime(now.Add(time.Duration(i*10+j) * time.Second)),
			}
		}
		item := domain.QaBoardItem{
			ID:            qaID,
			SessionID:     sessionID,
			SchemaVersion: domain.SchemaVersion,
			IssueID:       "iss-1",
			Kind:          domain.QuestionDeeper,
			Prompt:        fmt.Sprintf("question prompt %d", i),
			Upvotes:       i,
			PriorityScore: float64(i) * 0.01,
			MergedFrom:    []string{},
			Status:        domain.QaStatusOpen,
			Contributions: contribs,
			CreatedAt:     ts,
			UpdatedAt:     ts,
		}
		if err := store.SaveQaItems(ctx, item); err != nil {
			b.Fatalf("SaveQaItems %d: %v", i, err)
		}
	}
}

func BenchmarkLoadSessionSnapshot(b *testing.B) {
	store := openBenchStore(b)
	const sessionID = "bench-sess"
	seedSnapshotBench(b, store, sessionID)
	ctx := context.Background()

	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		snap, err := store.LoadSessionSnapshot(ctx, sessionID)
		if err != nil {
			b.Fatalf("LoadSessionSnapshot: %v", err)
		}
		if len(snap.StageEvents) != 200 || len(snap.QaItems) != 50 {
			b.Fatalf("unexpected snapshot counts: events=%d qa=%d", len(snap.StageEvents), len(snap.QaItems))
		}
	}
}
