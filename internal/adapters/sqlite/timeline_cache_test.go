package sqlite

import (
	"context"
	"fmt"
	"math/rand/v2"
	"slices"
	"testing"
	"time"

	"ai-forum/internal/domain"
)

// 발언이 어떤 순서로 저장되고 언제 읽히든, 기억해 둔 발언은 디스크에서 새로 읽은 것과 같다.
func TestData001CachedTimelineEqualsTheStoredOne(t *testing.T) {
	ctx, now := context.Background(), time.Date(2026, 12, 25, 0, 0, 0, 0, time.UTC)
	store, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	for seed := range uint64(20) {
		rng := rand.New(rand.NewPCG(seed, 7)) //nolint:gosec // 되풀이할 수 있는 난수가 필요하다.
		session := sampleSession(now)
		session.ID = fmt.Sprint("forum-", seed)
		if err := store.SaveSession(ctx, session); err != nil {
			t.Fatal(err)
		}
		order := rng.Perm(12)
		if seed%2 == 0 {
			slices.Sort(order)
		}
		for _, i := range order {
			seq := int64(i + 1)
			if err := store.AppendStageEvent(ctx, domain.StageEvent{
				ID: fmt.Sprint("ev-", seed, "-", seq), SessionID: session.ID, SchemaVersion: domain.SchemaVersion, Seq: seq,
				PhaseID: "p", Stage: domain.StagePanel, SpeakerID: "a", SpeechAct: domain.ActClaim,
				Summary: "요약", Body: fmt.Sprint("말 ", seq), Timestamp: now,
			}); err != nil {
				t.Fatal(err)
			}
			after := rng.Int64N(14)
			got, err := store.ListStageEvents(ctx, session.ID, after)
			if err != nil {
				t.Fatal(err)
			}
			want, err := store.queryStageEvents(ctx, session.ID, after)
			if err != nil {
				t.Fatal(err)
			}
			if !slices.EqualFunc(got, want, func(a, b domain.StageEvent) bool { return a.Seq == b.Seq && a.Body == b.Body }) {
				t.Fatalf("seed %d: %d 뒤의 발언이 %d개인데 %d개를 읽었다", seed, after, len(want), len(got))
			}
		}
	}
}
