package sqlite

import (
	"context"
	"errors"
	"path/filepath"
	"testing"
	"time"

	"ai-forum/internal/domain"
)

func sampleParticipants() []domain.Participant {
	return []domain.Participant{
		{
			ID:       "p-mod",
			Name:     "사회자 AI",
			Role:     domain.RoleModerator,
			Subtopic: "개회",
			Perspective: domain.Perspective{
				Domain:           "orchestration",
				Lens:             "neutral",
				Stance:           "balanced",
				ProvocationLevel: 20,
			},
		},
		{
			ID:       "p-1",
			Name:     "안전 공학자",
			Role:     domain.RolePresenter,
			Subtopic: "실패 모드와 가드레일",
			Perspective: domain.Perspective{
				Domain:           "safety",
				Lens:             "risk-analysis",
				Stance:           "cautious",
				ProvocationLevel: 65,
			},
		},
		{
			ID:       "p-2",
			Name:     "경제학자",
			Role:     domain.RoleGuestPanelist,
			Subtopic: "비용과 시장 채택",
			Perspective: domain.Perspective{
				Domain:           "economics",
				Lens:             "incentive-design",
				Stance:           "pragmatic",
				ProvocationLevel: 75,
			},
		},
	}
}

func sampleSession(now time.Time) domain.ForumSession {
	return domain.ForumSession{
		ID:                "sess-1",
		SchemaVersion:     domain.SchemaVersion,
		Topic:             "자율 에이전트 거버넌스",
		Blueprint:         domain.DefaultStandardForumBlueprint(),
		CurrentPhaseIndex: 1,
		CurrentStage:      domain.StagePresentation,
		ControlMode:       domain.ModeAuto,
		VenueTheme:        domain.VenueTwilightStudio,
		Status:            domain.StatusRunning,
		Participants:      sampleParticipants(),
		CreatedAt:         now,
		UpdatedAt:         now,
	}
}

func sampleFrame(now time.Time) domain.DiscussionFrame {
	return domain.DiscussionFrame{
		ID:            "frame-1",
		SessionID:     "sess-1",
		SchemaVersion: domain.SchemaVersion,
		FramedBy:      domain.FrameByModeratorAI,
		CoreQuestions: []string{"자율성과 통제 가능성은 어디서 균형을 이루는가?"},
		ScopeAndRules: []string{"근거 없는 낙관론 배제"},
		Subtopics:     []string{"안전 가드레일", "경제적 유인"},
		TensionAxes:   []string{"속도 vs 검증"},
		CreatedAt:     now,
	}
}

func TestData001SQLiteMigrationsAndSchema(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "schema.db")
	store, err := Open(dbPath)
	if err != nil {
		t.Fatalf("Open failed: %v", err)
	}

	required := []string{
		"schema_migrations",
		"sessions",
		"participants",
		"stage_events",
		"discussion_frames",
		"issue_summaries",
		"qa_items",
		"qa_comments",
		"qa_upvotes",
		"proceedings",
	}
	for _, table := range required {
		var name string
		err := store.db.QueryRow(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`, table).Scan(&name)
		if err != nil {
			t.Errorf("expected table %q to exist: %v", table, err)
		}
	}
	if err := store.Close(); err != nil {
		t.Fatalf("Close failed: %v", err)
	}

	// Reopening must be idempotent.
	reopened, err := Open(dbPath)
	if err != nil {
		t.Fatalf("reopen failed: %v", err)
	}
	defer reopened.Close()

	var count int
	if err := reopened.db.QueryRow(`SELECT COUNT(*) FROM schema_migrations`).Scan(&count); err != nil {
		t.Fatalf("count schema_migrations: %v", err)
	}
	if count != len(migrations) {
		t.Fatalf("expected %d applied migrations, got %d", len(migrations), count)
	}
}

func TestData001SQLiteFilePersistenceAndSnapshotRestore(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 12, 21, 9, 40, 0, 123456000, time.UTC)
	dbPath := filepath.Join(t.TempDir(), "forum.db")

	store, err := Open(dbPath)
	if err != nil {
		t.Fatalf("Open failed: %v", err)
	}

	sess := sampleSession(now)
	if err := store.SaveSession(ctx, sess); err != nil {
		t.Fatalf("SaveSession: %v", err)
	}

	frame := sampleFrame(now.Add(1 * time.Second))
	if err := store.SaveDiscussionFrame(ctx, frame); err != nil {
		t.Fatalf("SaveDiscussionFrame: %v", err)
	}

	summary := domain.IssueSummary{
		ID:            "sum-1",
		SessionID:     sess.ID,
		SchemaVersion: domain.SchemaVersion,
		SpeakerID:     "p-1",
		Subtopic:      "실패 모드와 가드레일",
		Summary:       "실행 전 권한 경계 검증이 필요하다.",
		Evidence:      []domain.Evidence{{ID: "ev-1", Summary: "권한 에스컬레이션 사례 12건", SourceRef: "sec-report"}},
		Issues:        []domain.Issue{{ID: "iss-1", Title: "권한 경계", Description: "최소 권한 적용 범위", RaisedBy: "p-1"}},
		CreatedAt:     now.Add(2 * time.Second),
	}
	if err := store.SaveIssueSummary(ctx, summary); err != nil {
		t.Fatalf("SaveIssueSummary: %v", err)
	}

	ev := domain.StageEvent{
		ID:            "evt-1",
		SessionID:     sess.ID,
		SchemaVersion: domain.SchemaVersion,
		Seq:           1,
		PhaseID:       "expert-presentations",
		Stage:         domain.StagePresentation,
		SpeakerID:     "p-1",
		SpeechAct:     domain.ActPresent,
		IssueID:       "iss-1",
		Summary:       "가드레일 발표",
		Body:          "핵심 실패 모드를 정리한다.",
		InnerThought:  "경제학자의 반론에 대비하자.",
		Choreography: &domain.StageChoreography{
			SpotlightID: "p-1",
			FocusTarget: "p-2",
			HeatDelta:   15,
			Reactions:   map[string]string{"p-2": "skeptical"},
		},
		TokenCount: 142,
		Timestamp:  now.Add(3 * time.Second),
	}
	if err := store.AppendStageEvent(ctx, ev); err != nil {
		t.Fatalf("AppendStageEvent: %v", err)
	}

	qaItem := domain.QaBoardItem{
		ID:            "qa-1",
		SessionID:     sess.ID,
		SchemaVersion: domain.SchemaVersion,
		IssueID:       "iss-1",
		Kind:          domain.QuestionDeeper,
		Prompt:        "현장에서 권한 경계를 어떻게 자동 검증할 것인가?",
		Upvotes:       1,
		PriorityScore: 0.85,
		MergedFrom:    []string{"qa-dup-1"},
		Status:        domain.QaStatusAnswered,
		Contributions: []domain.AudienceContribution{
			{ID: "c-1", AuthorID: "aud-1", Kind: domain.ContributionExperience, Body: "CI 게이트에서 30% 감소", CreatedAt: formatTime(now.Add(4 * time.Second))},
			{ID: "c-2", AuthorID: "aud-2", Kind: domain.ContributionAlternative, Body: "샌드박스 프록시 도입", CreatedAt: formatTime(now.Add(5 * time.Second))},
			{ID: "c-3", AuthorID: "aud-3", Kind: domain.ContributionSocialConvention, Body: "배포 전 2인 승인 관행", CreatedAt: formatTime(now.Add(6 * time.Second))},
			{ID: "c-4", AuthorID: "aud-4", Kind: domain.ContributionBelief, Body: "자동화만으로는 책임 공백이 남음", CreatedAt: formatTime(now.Add(7 * time.Second))},
			{ID: "c-5", AuthorID: "aud-5", Kind: domain.ContributionHeuristic, Body: "외부 부작용 API만 하드 게이트", CreatedAt: formatTime(now.Add(8 * time.Second))},
		},
		Answer: &domain.HigherOrderAnswer{
			SpeakerID:               "p-1",
			ConventionAudit:         "2인 승인 관행은 지연 비용이 크다.",
			TradeoffAnalysis:        "정밀도와 배포 속도 간 균형",
			ElevatedSynthesis:       "외부 부작용 API에 한정한 샌드박스 프록시 + 자동 감사를 권장한다.",
			ReferencedContributions: []string{"c-2", "c-5"},
			AnsweredAt:              formatTime(now.Add(9 * time.Second)),
		},
		CreatedAt: formatTime(now.Add(4 * time.Second)),
		UpdatedAt: formatTime(now.Add(9 * time.Second)),
	}
	if err := store.SaveQaItems(ctx, qaItem); err != nil {
		t.Fatalf("SaveQaItems: %v", err)
	}

	newVotes, err := store.RecordQaUpvote(ctx, domain.QaUpvoteRecord{
		ID:        "uv-1",
		SessionID: sess.ID,
		QaItemID:  qaItem.ID,
		VoterID:   "aud-9",
		Delta:     2,
		CreatedAt: now.Add(10 * time.Second),
	})
	if err != nil {
		t.Fatalf("RecordQaUpvote: %v", err)
	}
	if newVotes != 3 {
		t.Fatalf("expected 3 upvotes, got %d", newVotes)
	}

	proc := domain.ForumProceedings{
		ID:               "proc-1",
		SessionID:        sess.ID,
		SchemaVersion:    domain.SchemaVersion,
		Topic:            sess.Topic,
		Frame:            frame,
		KeyEvidence:      summary.Evidence,
		Issues:           summary.Issues,
		Agreements:       []string{"외부 부작용 API 경계 강화"},
		OpenTradeoffs:    []string{"감사 비용 vs 속도"},
		TopQA:            []domain.QaBoardItem{qaItem},
		SpinOffSeedTopic: []string{"샌드박스 프록시 표준화"},
		CreatedAt:        now.Add(11 * time.Second),
	}
	if err := store.SaveProceedings(ctx, proc); err != nil {
		t.Fatalf("SaveProceedings: %v", err)
	}

	if err := store.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}

	reopened, err := Open(dbPath)
	if err != nil {
		t.Fatalf("reopen: %v", err)
	}
	defer reopened.Close()

	snap, err := reopened.LoadSessionSnapshot(ctx, sess.ID)
	if err != nil {
		t.Fatalf("LoadSessionSnapshot: %v", err)
	}
	if snap.Session.ID != sess.ID || len(snap.Session.Participants) != 3 {
		t.Fatalf("unexpected session snapshot: %+v", snap.Session)
	}
	if snap.Session.VenueTheme != domain.VenueTwilightStudio {
		t.Fatalf("expected persisted venue_theme %q, got %q", domain.VenueTwilightStudio, snap.Session.VenueTheme)
	}
	if snap.Frame == nil || snap.Frame.ID != frame.ID {
		t.Fatalf("expected frame %q, got %+v", frame.ID, snap.Frame)
	}
	if len(snap.IssueSummaries) != 1 || snap.IssueSummaries[0].ID != summary.ID {
		t.Fatalf("unexpected issue summaries: %+v", snap.IssueSummaries)
	}
	if len(snap.StageEvents) != 1 || snap.StageEvents[0].Choreography == nil || snap.StageEvents[0].Choreography.SpotlightID != "p-1" {
		t.Fatalf("unexpected stage events: %+v", snap.StageEvents)
	}
	if len(snap.QaItems) != 1 {
		t.Fatalf("expected 1 qa item, got %d", len(snap.QaItems))
	}
	gotQA := snap.QaItems[0]
	if gotQA.Upvotes != 3 || len(gotQA.Contributions) != 5 || gotQA.Answer == nil || gotQA.Answer.SpeakerID != "p-1" {
		t.Fatalf("unexpected qa item: %+v", gotQA)
	}
	if snap.Proceedings == nil || snap.Proceedings.ID != proc.ID {
		t.Fatalf("expected proceedings %q, got %+v", proc.ID, snap.Proceedings)
	}
}

func TestData001SQLiteTimelineReplayAndValidationGuards(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 12, 21, 9, 45, 0, 0, time.UTC)

	store, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open memory: %v", err)
	}
	defer store.Close()

	// Unknown session returns domain.ErrNotFound.
	if _, err := store.GetSession(ctx, "missing"); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
	if _, err := store.LoadSessionSnapshot(ctx, "missing"); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("expected ErrNotFound on snapshot, got %v", err)
	}

	// Reject invalid session (single-lens echo chamber) without mutating DB.
	badSess := sampleSession(now)
	badSess.ID = "bad-sess"
	badSess.Participants = []domain.Participant{
		{ID: "a", Name: "A", Role: domain.RolePresenter, Perspective: domain.Perspective{Lens: "same"}},
		{ID: "b", Name: "B", Role: domain.RoleGuestPanelist, Perspective: domain.Perspective{Lens: "SAME"}},
	}
	if err := store.SaveSession(ctx, badSess); err == nil {
		t.Fatal("expected single-lens session to be rejected")
	}
	if _, err := store.GetSession(ctx, badSess.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("rejected session should not persist, got %v", err)
	}

	// Save valid session for replay and upvote guard checks.
	sess := sampleSession(now)
	if err := store.SaveSession(ctx, sess); err != nil {
		t.Fatalf("SaveSession: %v", err)
	}

	for seq := int64(1); seq <= 3; seq++ {
		ev := domain.StageEvent{
			ID:            "evt-" + string(rune('0'+seq)),
			SessionID:     sess.ID,
			SchemaVersion: domain.SchemaVersion,
			Seq:           seq,
			PhaseID:       "expert-presentations",
			Stage:         domain.StagePresentation,
			SpeakerID:     "p-1",
			SpeechAct:     domain.ActPresent,
			Summary:       "summary",
			Body:          "body",
			TokenCount:    10,
			Timestamp:     now.Add(time.Duration(seq) * time.Second),
		}
		if err := store.AppendStageEvent(ctx, ev); err != nil {
			t.Fatalf("AppendStageEvent seq=%d: %v", seq, err)
		}
	}

	for _, tc := range []struct {
		afterSeq int64
		wantLen  int
	}{
		{0, 3},
		{1, 2},
		{2, 1},
		{3, 0},
	} {
		got, err := store.ListStageEvents(ctx, sess.ID, tc.afterSeq)
		if err != nil {
			t.Fatalf("ListStageEvents(%d): %v", tc.afterSeq, err)
		}
		if len(got) != tc.wantLen {
			t.Fatalf("afterSeq=%d: want %d events, got %d", tc.afterSeq, tc.wantLen, len(got))
		}
	}

	// Negative upvote guard without mutating DB.
	qa := domain.QaBoardItem{
		ID:            "qa-guard",
		SessionID:     sess.ID,
		SchemaVersion: domain.SchemaVersion,
		Kind:          domain.QuestionFollowUp,
		Prompt:        "test prompt",
		Upvotes:       1,
		CreatedAt:     formatTime(now),
		UpdatedAt:     formatTime(now),
	}
	if err := store.SaveQaItems(ctx, qa); err != nil {
		t.Fatalf("SaveQaItems: %v", err)
	}
	if _, err := store.RecordQaUpvote(ctx, domain.QaUpvoteRecord{
		ID:        "uv-neg",
		SessionID: sess.ID,
		QaItemID:  qa.ID,
		VoterID:   "aud-1",
		Delta:     -2,
		CreatedAt: now.Add(time.Second),
	}); err == nil {
		t.Fatal("expected negative resulting upvotes to fail")
	}

	snap, err := store.LoadSessionSnapshot(ctx, sess.ID)
	if err != nil {
		t.Fatalf("LoadSessionSnapshot: %v", err)
	}
	if len(snap.QaItems) != 1 || snap.QaItems[0].Upvotes != 1 {
		t.Fatalf("expected upvotes to remain 1 after rejected delta, got %+v", snap.QaItems)
	}
}
