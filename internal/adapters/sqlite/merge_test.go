package sqlite

import (
	"context"
	"fmt"
	"math/rand/v2"
	"path/filepath"
	"testing"
	"time"

	"ai-forum/internal/domain"
)

func openMergeStore(t *testing.T, count int) (*Store, []string) {
	t.Helper()
	ctx := context.Background()
	store, err := Open(filepath.Join(t.TempDir(), "merge.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	now := time.Now().UTC()
	bp := domain.DefaultStandardForumBlueprint()
	if err := store.SaveSession(ctx, domain.ForumSession{
		ID: "s", SchemaVersion: domain.SchemaVersion, Topic: "합치기", Blueprint: bp,
		CurrentStage: bp.Phases[0].Stage, ControlMode: domain.ModeManualIntervention,
		VenueTheme: domain.DefaultVenueTheme(), Status: domain.StatusDraft,
		Participants: sampleParticipants(), CreatedAt: now, UpdatedAt: now,
	}); err != nil {
		t.Fatal(err)
	}
	ids := make([]string, count)
	for i := range ids {
		ids[i] = fmt.Sprintf("q%d", i)
		if err := store.SaveQaItems(ctx, domain.QaBoardItem{
			ID: ids[i], SessionID: "s", SchemaVersion: domain.SchemaVersion,
			Kind: domain.QuestionDeeper, Prompt: ids[i], Upvotes: i + 1, Status: domain.QaStatusOpen,
			Contributions: []domain.AudienceContribution{{
				ID: "c-" + ids[i], AuthorID: "a", Kind: domain.ContributionExperience, Body: ids[i],
			}},
		}); err != nil {
			t.Fatal(err)
		}
	}
	return store, ids
}

// FORUM-002 invariant: whatever the merge order, reloading finds every vote and contribution on
// the questions that are still live.
func Test_forum_002_merges_lose_nothing_after_reload(t *testing.T) {
	ctx := context.Background()
	for seed := range uint64(8) {
		rng := rand.New(rand.NewPCG(seed, 1))
		store, live := openMergeStore(t, 5)
		for len(live) > 1 {
			rng.Shuffle(len(live), func(i, j int) { live[i], live[j] = live[j], live[i] })
			target, err := store.GetQaItem(ctx, "s", live[0])
			if err != nil {
				t.Fatal(err)
			}
			source, err := store.GetQaItem(ctx, "s", live[1])
			if err != nil {
				t.Fatal(err)
			}
			if err := target.Absorb(&source, "2026-01-01T00:00:00Z"); err != nil {
				t.Fatal(err)
			}
			if err := store.SaveQaItems(ctx, target, source); err != nil {
				t.Fatal(err)
			}
			live = append(live[:1], live[2:]...)

			votes, comments := 0, 0
			for _, id := range live {
				item, err := store.GetQaItem(ctx, "s", id)
				if err != nil {
					t.Fatal(err)
				}
				votes += item.Upvotes
				comments += len(item.Contributions)
			}
			if votes != 15 || comments != 5 {
				t.Fatalf("seed %d, %d live: votes=%d comments=%d, want 15 and 5", seed, len(live), votes, comments)
			}
		}
	}
}

func Test_data_001_migration_returns_comments_left_on_merged_questions(t *testing.T) {
	ctx := context.Background()
	store, _ := openMergeStore(t, 4)
	// q0 was merged into q1, then q1 into q2, by a version that left the comments behind.
	if _, err := store.db.ExecContext(ctx, `
UPDATE qa_items SET status = 'merged', merged_from_json = '["q0"]' WHERE id = 'q1';
UPDATE qa_items SET status = 'merged' WHERE id = 'q0';
UPDATE qa_items SET merged_from_json = '["q1","q0"]' WHERE id = 'q2';
DELETE FROM schema_migrations WHERE version = 3;`); err != nil {
		t.Fatal(err)
	}
	if err := store.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	for id, want := range map[string]int{"q0": 0, "q1": 0, "q2": 3, "q3": 1} {
		item, err := store.GetQaItem(ctx, "s", id)
		if err != nil {
			t.Fatal(err)
		}
		if len(item.Contributions) != want {
			t.Errorf("%s has %d comments, want %d", id, len(item.Contributions), want)
		}
	}
}
