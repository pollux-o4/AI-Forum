package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"path/filepath"
	"reflect"
	"testing"
	"time"

	"ai-forum/internal/adapters/sqlite/dbtest"
	"ai-forum/internal/domain"
)

func sampleParticipants() []domain.Participant {
	return []domain.Participant{
		{ID: "p-mod", Name: "사회자 AI", Role: domain.RoleModerator, Subtopic: "개회", Perspective: domain.Perspective{Domain: "orchestration", Lens: "neutral", Stance: "balanced", ProvocationLevel: 20}},
		{ID: "p-1", Name: "안전 공학자", Role: domain.RolePresenter, Subtopic: "실패 모드와 가드레일", Perspective: domain.Perspective{Domain: "safety", Lens: "risk-analysis", Stance: "cautious", ProvocationLevel: 65}},
		{ID: "p-2", Name: "경제학자", Role: domain.RoleGuestPanelist, Subtopic: "비용과 시장 채택", Perspective: domain.Perspective{Domain: "economics", Lens: "incentive-design", Stance: "pragmatic", ProvocationLevel: 75}},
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
		"schema_migrations", "sessions", "participants", "stage_events",
		"discussion_frames", "qa_items", "qa_comments",
		"qa_upvotes", "proceedings",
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
	dbPath := dbtest.Path(t, Open)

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

	evidence := []domain.Evidence{{ID: "ev-1", Summary: "권한 에스컬레이션 사례 12건", SourceRef: "sec-report"}}
	raised := []domain.Issue{{ID: "iss-1", Title: "권한 경계", Description: "최소 권한 적용 범위", RaisedBy: "p-1"}}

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
		Summary:       "실행 전 권한 경계 검증이 필요하다.",
		Body:          "핵심 실패 모드를 정리한다.",
		InnerThought:  "경제학자의 반론에 대비하자.",
		Evidence:      evidence,
		Raised:        raised,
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
		ID:            "proc-1",
		SessionID:     sess.ID,
		SchemaVersion: domain.SchemaVersion,
		Topic:         sess.Topic,
		Frame:         frame,
		KeyEvidence:   evidence,
		Points: domain.Board{
			{ID: "settled-0", Title: "외부 부작용 API 경계 강화", Status: domain.PointSettled},
			{ID: "open-0", Title: "감사 비용 vs 속도", Status: domain.PointContested},
		},
		TopQA:     []domain.QaBoardItem{qaItem},
		CreatedAt: now.Add(11 * time.Second),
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
	if len(snap.StageEvents) != 1 || snap.StageEvents[0].Choreography == nil || snap.StageEvents[0].Choreography.SpotlightID != "p-1" {
		t.Fatalf("unexpected stage events: %+v", snap.StageEvents)
	}
	if !reflect.DeepEqual(snap.StageEvents[0].Evidence, evidence) || !reflect.DeepEqual(snap.StageEvents[0].Raised, raised) {
		t.Fatalf("unexpected event evidence/raised: %+v", snap.StageEvents[0])
	}
	if len(snap.QaItems) != 1 {
		t.Fatalf("expected 1 qa item, got %d", len(snap.QaItems))
	}
	gotQA := snap.QaItems[0]
	if gotQA.Upvotes != 3 || len(gotQA.Contributions) != 5 || gotQA.Answer == nil || gotQA.Answer.SpeakerID != "p-1" {
		t.Fatalf("unexpected qa item: %+v", gotQA)
	}
	if snap.Proceedings == nil || snap.Proceedings.ID != proc.ID || !reflect.DeepEqual(snap.Proceedings.Points, proc.Points) {
		t.Fatalf("expected proceedings %q with points, got %+v", proc.ID, snap.Proceedings)
	}
}

func TestData001SQLiteTimelineReplayAndValidationGuards(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 12, 21, 9, 45, 0, 0, time.UTC)

	store := dbtest.Open(t, Open)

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

func Test_data_005_migration(t *testing.T) {
	ctx := context.Background()
	dbPath := filepath.Join(t.TempDir(), "v6.db")
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	db.SetMaxOpenConns(1)
	if _, err := db.ExecContext(ctx, `CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)`); err != nil {
		t.Fatalf("create schema_migrations: %v", err)
	}
	now := formatTime(time.Date(2026, 12, 25, 12, 0, 0, 0, time.UTC))
	for _, m := range migrations[:6] {
		if _, err := db.ExecContext(ctx, m.sql); err != nil {
			t.Fatalf("apply v%d: %v", m.version, err)
		}
		if _, err := db.ExecContext(ctx, `INSERT INTO schema_migrations VALUES (?, ?, ?)`, m.version, m.name, now); err != nil {
			t.Fatalf("record v%d: %v", m.version, err)
		}
	}

	const frameJSON = `{"framed_by":"moderator_ai","core_questions":["q1"]}`
	for _, sid := range []string{"s1", "s2"} {
		if _, err := db.ExecContext(ctx, `INSERT INTO sessions (id, schema_version, topic, blueprint_json, current_phase_index, current_stage, control_mode, status, created_at, updated_at) VALUES (?, ?, 'topic', '{}', 0, 'presentation', 'auto', 'completed', ?, ?)`, sid, domain.SchemaVersion, now, now); err != nil {
			t.Fatalf("insert session %s: %v", sid, err)
		}
	}
	evJSON := `[{"id":"ev-1","summary":"근거1"}]`
	issJSON := `[{"id":"iss-1","title":"쟁점1","description":"설명1","raised_by":"p-1"}]`
	if _, err := db.ExecContext(ctx, `INSERT INTO stage_events (id, session_id, schema_version, seq, phase_id, stage, speaker_id, speech_act, summary, body, timestamp) VALUES ('e1', 's1', ?, 1, 'p', 'presentation', 'p-1', 'present', '발표 요약', '본문', ?)`, domain.SchemaVersion, now); err != nil {
		t.Fatalf("insert stage_event e1: %v", err)
	}
	if _, err := db.ExecContext(ctx, `INSERT INTO stage_events (id, session_id, schema_version, seq, phase_id, stage, speaker_id, speech_act, summary, body, timestamp) VALUES ('e2', 's1', ?, 2, 'p', 'presentation', 'p-1', 'present', '발표 요약', '본문2', ?)`, domain.SchemaVersion, now); err != nil {
		t.Fatalf("insert stage_event e2: %v", err)
	}
	if _, err := db.ExecContext(ctx, `INSERT INTO issue_summaries (id, session_id, schema_version, speaker_id, subtopic, summary, evidence_json, issues_json, created_at) VALUES ('sum1', 's1', ?, 'p-1', 'sub', '발표 요약', ?, ?, ?)`, domain.SchemaVersion, evJSON, issJSON, now); err != nil {
		t.Fatalf("insert issue_summary: %v", err)
	}
	if _, err := db.ExecContext(ctx, `INSERT INTO proceedings (id, session_id, schema_version, topic, frame_json, key_evidence_json, issues_json, agreements_json, open_tradeoffs_json, top_qa_json, spinoff_seed_topics_json, created_at) VALUES ('p1', 's1', ?, 't1', ?, '[]', '[]', '["합의 A"]', '["논의 B"]', '[]', '[]', ?)`, domain.SchemaVersion, frameJSON, now); err != nil {
		t.Fatalf("insert proceedings p1: %v", err)
	}
	if _, err := db.ExecContext(ctx, `INSERT INTO proceedings (id, session_id, schema_version, topic, frame_json, key_evidence_json, issues_json, agreements_json, open_tradeoffs_json, top_qa_json, spinoff_seed_topics_json, created_at) VALUES ('p2', 's2', ?, 't2', ?, '[]', '[]', 'null', '[]', '[]', '[]', ?)`, domain.SchemaVersion, frameJSON, now); err != nil {
		t.Fatalf("insert proceedings p2: %v", err)
	}
	if err := db.Close(); err != nil {
		t.Fatalf("close v6 db: %v", err)
	}

	store, err := Open(dbPath)
	if err != nil {
		t.Fatalf("Open (migrate v7): %v", err)
	}
	defer store.Close()

	events, err := store.ListStageEvents(ctx, "s1", 0)
	if err != nil {
		t.Fatalf("ListStageEvents: %v", err)
	}
	if len(events) != 2 || len(events[0].Evidence) != 1 || events[0].Evidence[0].ID != "ev-1" || len(events[0].Raised) != 1 || events[0].Raised[0].ID != "iss-1" {
		t.Fatalf("expected evidence/raised on seq=1 event, got %+v", events)
	}
	if len(events[1].Evidence) != 0 || len(events[1].Raised) != 0 {
		t.Fatalf("expected seq=2 event to stay empty, got %+v", events[1])
	}

	p1, err := store.loadProceedings(ctx, "s1")
	if err != nil || p1 == nil {
		t.Fatalf("loadProceedings s1: %v, %+v", err, p1)
	}
	want := domain.Board{
		{ID: "settled-0", Title: "합의 A", Status: domain.PointSettled, Seq: 0},
		{ID: "open-0", Title: "논의 B", Status: domain.PointContested, Seq: 0},
	}
	if !reflect.DeepEqual(p1.Points, want) {
		t.Fatalf("p1.Points = %+v, want %+v", p1.Points, want)
	}
	p2, err := store.loadProceedings(ctx, "s2")
	if err != nil || p2 == nil || len(p2.Points) != 0 {
		t.Fatalf("expected empty points for null row, got %+v (err=%v)", p2, err)
	}
}

func Test_data_005_snapshot_points(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 12, 25, 12, 30, 0, 0, time.UTC)
	store := dbtest.Open(t, Open)

	sess := sampleSession(now)
	if err := store.SaveSession(ctx, sess); err != nil {
		t.Fatalf("SaveSession: %v", err)
	}
	frame := sampleFrame(now)
	frame.Carried = &domain.Carried{
		SessionID: "prev",
		Topic:     "이전 포럼",
		Points:    domain.Board{{ID: "c-1", Title: "이월 쟁점", Status: domain.PointOpen}},
	}
	if err := store.SaveDiscussionFrame(ctx, frame); err != nil {
		t.Fatalf("SaveDiscussionFrame: %v", err)
	}
	events := []domain.StageEvent{
		{
			ID: "e1", SessionID: sess.ID, SchemaVersion: domain.SchemaVersion, Seq: 1,
			PhaseID: "p", Stage: domain.StagePresentation, SpeakerID: "p-1", SpeechAct: domain.ActPresent,
			Summary: "쟁점 제기", Body: "body", TokenCount: 10, Timestamp: now,
			Raised: []domain.Issue{{ID: "iss-1", Title: "권한 경계", Description: "최소 권한", RaisedBy: "p-1"}},
		},
		{
			ID: "e2", SessionID: sess.ID, SchemaVersion: domain.SchemaVersion, Seq: 2,
			PhaseID: "p", Stage: domain.StagePanel, SpeakerID: "p-2", SpeechAct: domain.ActRebuttal,
			IssueID: "iss-1", Summary: "비용 우려", Body: "body", TokenCount: 10, Timestamp: now.Add(time.Second),
			Evidence: []domain.Evidence{{ID: "ev-1", Summary: "지연 20% 증가"}},
		},
	}
	for _, ev := range events {
		if err := store.AppendStageEvent(ctx, ev); err != nil {
			t.Fatalf("AppendStageEvent: %v", err)
		}
	}

	snap, err := store.LoadSessionSnapshot(ctx, sess.ID)
	if err != nil {
		t.Fatalf("LoadSessionSnapshot: %v", err)
	}
	want := domain.ForumBoard(snap.Frame, snap.StageEvents)
	if !reflect.DeepEqual(snap.Points, want) {
		t.Fatalf("snap.Points = %+v, want %+v", snap.Points, want)
	}
}
