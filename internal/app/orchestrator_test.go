package app

import (
	"ai-forum/internal/domain"
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"testing"
	"testing/quick"
	"time"
)

type memStore struct {
	mu          sync.Mutex
	sessions    map[string]domain.ForumSession
	frames      map[string]domain.DiscussionFrame
	summaries   map[string][]domain.IssueSummary
	events      map[string][]domain.StageEvent
	qaItems     map[string][]domain.QaBoardItem
	proceedings map[string]domain.ForumProceedings
}

func newMemStore() *memStore {
	return &memStore{
		sessions:    make(map[string]domain.ForumSession),
		frames:      make(map[string]domain.DiscussionFrame),
		summaries:   make(map[string][]domain.IssueSummary),
		events:      make(map[string][]domain.StageEvent),
		qaItems:     make(map[string][]domain.QaBoardItem),
		proceedings: make(map[string]domain.ForumProceedings),
	}
}

func (m *memStore) SaveSession(_ context.Context, s domain.ForumSession) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.sessions[s.ID] = s
	return nil
}

func (m *memStore) GetSession(_ context.Context, id string) (domain.ForumSession, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	s, ok := m.sessions[id]
	if !ok {
		return domain.ForumSession{}, domain.ErrNotFound
	}
	return s, nil
}

func (m *memStore) ListSessions(_ context.Context) ([]domain.ForumSession, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]domain.ForumSession, 0, len(m.sessions))
	for _, s := range m.sessions {
		out = append(out, s)
	}
	return out, nil
}

func (m *memStore) SaveDiscussionFrame(_ context.Context, f domain.DiscussionFrame) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.frames[f.SessionID] = f
	return nil
}

func (m *memStore) SaveIssueSummary(_ context.Context, s domain.IssueSummary) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.summaries[s.SessionID] = append(m.summaries[s.SessionID], s)
	return nil
}

func (m *memStore) AppendStageEvent(_ context.Context, e domain.StageEvent) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.events[e.SessionID] = append(m.events[e.SessionID], e)
	return nil
}

func (m *memStore) ListStageEvents(_ context.Context, sessionID string, afterSeq int64) ([]domain.StageEvent, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []domain.StageEvent
	for _, e := range m.events[sessionID] {
		if e.Seq > afterSeq {
			out = append(out, e)
		}
	}
	return out, nil
}

func (m *memStore) SaveQaItem(_ context.Context, item domain.QaBoardItem) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	items := m.qaItems[item.SessionID]
	for i := range items {
		if items[i].ID == item.ID {
			items[i] = item
			m.qaItems[item.SessionID] = items
			return nil
		}
	}
	m.qaItems[item.SessionID] = append(items, item)
	return nil
}

func (m *memStore) AddQaContribution(_ context.Context, sessionID, qaItemID string, c domain.AudienceContribution) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	items := m.qaItems[sessionID]
	for i := range items {
		if items[i].ID == qaItemID {
			if err := items[i].AddContribution(c); err != nil {
				return err
			}
			items[i].RecalculatePriority()
			return nil
		}
	}
	return domain.ErrNotFound
}

func (m *memStore) RecordQaUpvote(_ context.Context, rec domain.QaUpvoteRecord) (int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	items := m.qaItems[rec.SessionID]
	for i := range items {
		if items[i].ID == rec.QaItemID {
			if err := items[i].ApplyUpvote(rec.Delta); err != nil {
				return 0, err
			}
			items[i].RecalculatePriority()
			return items[i].Upvotes, nil
		}
	}
	return 0, domain.ErrNotFound
}

func (m *memStore) SaveProceedings(_ context.Context, p domain.ForumProceedings) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.proceedings[p.SessionID] = p
	return nil
}

func (m *memStore) LoadSessionSnapshot(_ context.Context, sessionID string) (domain.SessionSnapshot, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	s, ok := m.sessions[sessionID]
	if !ok {
		return domain.SessionSnapshot{}, domain.ErrNotFound
	}
	snap := domain.SessionSnapshot{
		Session:        s,
		IssueSummaries: append([]domain.IssueSummary(nil), m.summaries[sessionID]...),
		StageEvents:    append([]domain.StageEvent(nil), m.events[sessionID]...),
		QaItems:        append([]domain.QaBoardItem(nil), m.qaItems[sessionID]...),
	}
	if f, ok := m.frames[sessionID]; ok {
		cp := f
		snap.Frame = &cp
	}
	if p, ok := m.proceedings[sessionID]; ok {
		cp := p
		snap.Proceedings = &cp
	}
	return snap, nil
}

type recordingBroadcaster struct {
	mu   sync.Mutex
	msgs []domain.WsMessage
}

func (b *recordingBroadcaster) Publish(_ string, payload any) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if m, ok := payload.(domain.WsMessage); ok {
		b.msgs = append(b.msgs, m)
	}
}

type recordingDriver struct {
	mu       sync.Mutex
	requests []domain.TurnContext
	fn       func(req domain.TurnContext) (domain.SpeechTurn, error)
}

func (d *recordingDriver) GenerateTurn(_ context.Context, req domain.TurnContext) (domain.SpeechTurn, error) {
	d.mu.Lock()
	d.requests = append(d.requests, req)
	fn := d.fn
	d.mu.Unlock()
	if fn != nil {
		return fn(req)
	}
	return domain.SpeechTurn{
		SpeakerID:  req.Speaker.ID,
		Act:        domain.ActClaim,
		Summary:    req.Speaker.Name + " summary",
		Body:       req.Speaker.Name + " body",
		TokenCount: 120,
		Evidence:   []domain.Evidence{{ID: "ev-" + req.Speaker.ID, Summary: "data point"}},
		NewIssues:  []domain.Issue{{ID: "iss-" + req.Speaker.ID, Title: req.Speaker.Subtopic, Description: "issue", RaisedBy: req.Speaker.ID}},
	}, nil
}

func testParticipants() []domain.Participant {
	return []domain.Participant{
		{
			ID:       "p-a",
			Name:     "Architect A",
			Role:     domain.RolePresenter,
			Subtopic: "Reliability",
			Perspective: domain.Perspective{
				Domain:           "systems",
				Lens:             "reliability",
				Stance:           "cautious",
				ProvocationLevel: 40,
			},
		},
		{
			ID:       "p-b",
			Name:     "Product B",
			Role:     domain.RolePresenter,
			Subtopic: "Velocity",
			Perspective: domain.Perspective{
				Domain:           "product",
				Lens:             "speed",
				Stance:           "aggressive",
				ProvocationLevel: 60,
			},
		},
	}
}

func TestForum001LifecycleModeSwitchAndRecovery(t *testing.T) {
	ctx := context.Background()
	store := newMemStore()
	bc := &recordingBroadcaster{}
	failOnce := true
	driver := &recordingDriver{
		fn: func(req domain.TurnContext) (domain.SpeechTurn, error) {
			if req.Phase.Stage == domain.StageKeynote && failOnce {
				failOnce = false
				return domain.SpeechTurn{}, &domain.RateLimitError{RetryAfter: 5 * time.Millisecond, Message: "slow down"}
			}
			act := domain.ActClaim
			switch req.Phase.Stage {
			case domain.StageKeynote:
				act = domain.ActFrame
			case domain.StagePresentation:
				act = domain.ActPresent
			case domain.StagePanel:
				act = domain.ActRebuttal
			case domain.StageQA:
				act = domain.ActAnswer
			}
			return domain.SpeechTurn{
				SpeakerID:  req.Speaker.ID,
				Act:        act,
				Summary:    string(req.Phase.Stage) + " summary",
				Body:       string(req.Phase.Stage) + " body",
				TokenCount: 100,
				Evidence:   []domain.Evidence{{ID: "ev-" + req.Speaker.ID, Summary: "evidence"}},
				NewIssues:  []domain.Issue{{ID: "iss-" + req.Speaker.ID, Title: "issue", Description: "desc", RaisedBy: req.Speaker.ID}},
			}, nil
		},
	}

	orch := NewOrchestrator(store, driver, nil, bc)
	defer orch.StopAutoLoops()

	snap, err := orch.CreateSession(ctx, CreateSessionInput{
		ID:           "s-1",
		Topic:        "AI reliability vs velocity",
		Participants: testParticipants(),
		ControlMode:  domain.ModeManualIntervention,
		SeedQaItems: []domain.QaBoardItem{
			{ID: "q-1", Kind: domain.QuestionDeeper, Prompt: "How do we measure rollback safety?", Upvotes: 3},
		},
	})
	if err != nil {
		t.Fatalf("CreateSession: %v", err)
	}
	if snap.Session.CurrentStage != domain.StageKeynote {
		t.Fatalf("expected keynote, got %s", snap.Session.CurrentStage)
	}

	if _, err := orch.StartSession(ctx, "s-1"); err != nil {
		t.Fatalf("StartSession: %v", err)
	}

	// Keynote (recovers from RateLimitError retry) -> Presentation
	snap, err = orch.StepNext(ctx, "s-1")
	if err != nil {
		t.Fatalf("StepNext keynote: %v", err)
	}
	if snap.Session.CurrentStage != domain.StagePresentation {
		t.Fatalf("expected presentation, got %s", snap.Session.CurrentStage)
	}

	// Switch control mode mid-session without losing state
	snap, err = orch.SetControlMode(ctx, "s-1", domain.ModeAuto)
	if err != nil {
		t.Fatalf("SetControlMode: %v", err)
	}
	if snap.Session.ControlMode != domain.ModeAuto {
		t.Fatalf("expected auto_mode, got %s", snap.Session.ControlMode)
	}
	// Immediately switch back to manual for deterministic stepping
	if _, err := orch.SetControlMode(ctx, "s-1", domain.ModeManualIntervention); err != nil {
		t.Fatalf("SetControlMode manual: %v", err)
	}

	// Persistent failure preserves prior state
	driver.fn = func(req domain.TurnContext) (domain.SpeechTurn, error) {
		return domain.SpeechTurn{}, errors.New("upstream down")
	}
	if _, err := orch.StepNext(ctx, "s-1"); err == nil {
		t.Fatalf("expected error on persistent failure")
	}
	afterFail, err := orch.GetSnapshot(ctx, "s-1")
	if err != nil {
		t.Fatalf("GetSnapshot: %v", err)
	}
	if afterFail.Session.CurrentStage != domain.StagePresentation {
		t.Fatalf("expected stage preserved at presentation, got %s", afterFail.Session.CurrentStage)
	}
}

func TestForum002QaCompoundingMergeAndHigherOrderAnswer(t *testing.T) {
	ctx := context.Background()
	store := newMemStore()
	driver := &recordingDriver{}
	orch := NewOrchestrator(store, driver, nil, &recordingBroadcaster{})

	if _, err := orch.CreateSession(ctx, CreateSessionInput{
		ID:           "s-qa",
		Topic:        "Q&A compounding",
		Participants: testParticipants(),
		InitialFrame: &domain.DiscussionFrame{
			FramedBy:      domain.FrameByUser,
			CoreQuestions: []string{"What matters most?"},
		},
	}); err != nil {
		t.Fatalf("CreateSession: %v", err)
	}

	q1, err := orch.SubmitQaItem(ctx, "s-qa", domain.QaBoardItem{
		ID:     "q1",
		Kind:   domain.QuestionCounterOpinion,
		Prompt: "Legacy constraints slow migration",
	})
	if err != nil {
		t.Fatalf("SubmitQaItem q1: %v", err)
	}
	q2, err := orch.SubmitQaItem(ctx, "s-qa", domain.QaBoardItem{
		ID:      "q2",
		Kind:    domain.QuestionFollowUp,
		Prompt:  "Duplicate legacy constraint question",
		Upvotes: 2,
	})
	if err != nil {
		t.Fatalf("SubmitQaItem q2: %v", err)
	}

	if err := orch.AddQaContribution(ctx, "s-qa", q1.ID, domain.AudienceContribution{
		ID:       "c1",
		AuthorID: "aud-1",
		Kind:     domain.ContributionExperience,
		Body:     "We migrated incrementally over 3 quarters.",
	}); err != nil {
		t.Fatalf("AddQaContribution c1: %v", err)
	}
	if err := orch.AddQaContribution(ctx, "s-qa", q2.ID, domain.AudienceContribution{
		ID:       "c2",
		AuthorID: "aud-2",
		Kind:     domain.ContributionAlternative,
		Body:     "Use strangler fig proxy.",
	}); err != nil {
		t.Fatalf("AddQaContribution c2: %v", err)
	}

	votes, err := orch.UpvoteQaItem(ctx, "s-qa", q1.ID, "voter-1", 3)
	if err != nil {
		t.Fatalf("UpvoteQaItem: %v", err)
	}
	if votes != 3 {
		t.Fatalf("expected 3 votes, got %d", votes)
	}

	merged, err := orch.MergeQaItems(ctx, "s-qa", q1.ID, q2.ID)
	if err != nil {
		t.Fatalf("MergeQaItems: %v", err)
	}
	if merged.Upvotes != 5 || len(merged.Contributions) != 2 {
		t.Fatalf("expected 5 upvotes and 2 contributions, got %d and %d", merged.Upvotes, len(merged.Contributions))
	}

	answered, err := orch.AnswerQaItem(ctx, "s-qa", q1.ID, domain.HigherOrderAnswer{
		SpeakerID:         "p-a",
		ElevatedSynthesis: "Combine incremental rollout with strangler fig proxy.",
	})
	if err != nil {
		t.Fatalf("AnswerQaItem: %v", err)
	}
	if answered.Status != domain.QaStatusAnswered {
		t.Fatalf("expected answered status, got %s", answered.Status)
	}
}

func TestForum003BlindParallelDynamicPhaseInterventionAndSpinOff(t *testing.T) {
	ctx := context.Background()
	store := newMemStore()
	driver := &recordingDriver{}
	orch := NewOrchestrator(store, driver, nil, &recordingBroadcaster{})

	if _, err := orch.CreateSession(ctx, CreateSessionInput{
		ID:           "s-bp",
		Topic:        "Blind parallel debate",
		Participants: testParticipants(),
		InitialFrame: &domain.DiscussionFrame{
			FramedBy:      domain.FrameByUser,
			CoreQuestions: []string{"How to balance speed and safety?"},
		},
	}); err != nil {
		t.Fatalf("CreateSession: %v", err)
	}

	// Advance keynote -> presentation
	if _, err := orch.StepNext(ctx, "s-bp"); err != nil {
		t.Fatalf("keynote: %v", err)
	}
	// Run blind parallel presentation
	snap, err := orch.StepNext(ctx, "s-bp")
	if err != nil {
		t.Fatalf("presentation: %v", err)
	}
	if snap.Session.CurrentStage != domain.StagePanel {
		t.Fatalf("expected panel, got %s", snap.Session.CurrentStage)
	}

	// Verify blind parallel requests had RecentTurns == nil
	driver.mu.Lock()
	reqs := append([]domain.TurnContext(nil), driver.requests...)
	driver.mu.Unlock()
	for _, r := range reqs {
		if r.Phase.ExecutionMode == domain.ExecBlindParallel && r.RecentTurns != nil {
			t.Fatalf("expected nil RecentTurns during blind parallel for %s", r.Speaker.ID)
		}
	}

	// Apply dynamic interventions
	if _, err := orch.ApplyIntervention(ctx, "s-bp", domain.Intervention{
		Kind:     domain.InterventionSummonGuest,
		TargetID: "guest-1",
		Payload:  map[string]any{"name": "Ethicist", "lens": "ethics"},
	}); err != nil {
		t.Fatalf("summon_guest: %v", err)
	}
	if _, err := orch.ApplyIntervention(ctx, "s-bp", domain.Intervention{
		Kind:       domain.InterventionAdjustTone,
		TargetID:   "p-a",
		ToneOffset: 15,
	}); err != nil {
		t.Fatalf("adjust_tone: %v", err)
	}
	if _, err := orch.ApplyIntervention(ctx, "s-bp", domain.Intervention{
		Kind:    domain.InterventionInsertPhase,
		Payload: map[string]any{"id": "supp-pres", "title": "Supplemental"},
	}); err != nil {
		t.Fatalf("insert_phase: %v", err)
	}
	if _, err := orch.ApplyIntervention(ctx, "s-bp", domain.Intervention{
		Kind:    domain.InterventionUserSpeech,
		Content: "What about regulatory audit trails?",
	}); err != nil {
		t.Fatalf("user_speech: %v", err)
	}
	if _, err := orch.ApplyIntervention(ctx, "s-bp", domain.Intervention{
		Kind:    domain.InterventionInjectIssue,
		Content: "Auditability gap",
	}); err != nil {
		t.Fatalf("inject_issue: %v", err)
	}

	spin, err := orch.CreateSpinOff(ctx, "s-bp", "Deep dive: auditability")
	if err != nil {
		t.Fatalf("CreateSpinOff: %v", err)
	}
	if spin.Session.Topic != "Deep dive: auditability" {
		t.Fatalf("unexpected spin-off topic: %s", spin.Session.Topic)
	}

	// Force-advance through remaining phases to verify proceedings export
	for i := 0; i < 3; i++ {
		if _, err := orch.ApplyIntervention(ctx, "s-bp", domain.Intervention{Kind: domain.InterventionAdvancePhase}); err != nil {
			t.Fatalf("advance_phase %d: %v", i, err)
		}
	}
	if _, err := orch.StepNext(ctx, "s-bp"); err != nil {
		t.Fatalf("finalize qa: %v", err)
	}
	md, err := orch.GetProceedingsMarkdown(ctx, "s-bp")
	if err != nil {
		t.Fatalf("GetProceedingsMarkdown: %v", err)
	}
	if !strings.Contains(md, "# AI-Forum 회의록") {
		t.Fatalf("expected markdown header, got %q", md)
	}
}

func TestCost001ZeroPollingReusableTurnsAndContextCompression(t *testing.T) {
	store := newMemStore()
	driver := &recordingDriver{}
	orch := NewOrchestrator(store, driver, nil, nil)

	if orch.PollingCalls() != 0 {
		t.Fatalf("expected 0 polling calls, got %d", orch.PollingCalls())
	}
	if !SummaryWrapUpMode(10200) {
		t.Fatalf("expected wrap-up mode at 85%% of 12000")
	}
	if SummaryWrapUpMode(10000) {
		t.Fatalf("did not expect wrap-up mode below 85%%")
	}

	history := make([]domain.StageEvent, 8)
	for i := range history {
		history[i] = domain.StageEvent{
			SpeakerID: "p-a",
			SpeechAct: domain.ActClaim,
			Summary:   "s",
			Body:      strings.Repeat("x", 2000),
		}
	}
	session := domain.ForumSession{ID: "s-c", Topic: "Cost"}
	panelPhase := domain.PhaseSpec{ID: "panel", Stage: domain.StagePanel, ExecutionMode: domain.ExecInteractiveBoard}
	blindPhase := domain.PhaseSpec{ID: "pres", Stage: domain.StagePresentation, ExecutionMode: domain.ExecBlindParallel}
	state := &domain.ReusableTurnState{ParticipantID: "p-a", TurnThreadID: "t-1", TurnCount: 2}

	ctxPanel := BuildTurnContext(session, panelPhase, testParticipants()[0], state, nil, nil, history, nil)
	if len(ctxPanel.RecentTurns) != 4 {
		t.Fatalf("expected 4 recent turns, got %d", len(ctxPanel.RecentTurns))
	}
	if len([]rune(ctxPanel.RecentTurns[0].Body)) > 1201 {
		t.Fatalf("expected body truncated to <= 1200 chars (+ellipsis), got %d", len([]rune(ctxPanel.RecentTurns[0].Body)))
	}
	if ctxPanel.TurnState == nil || ctxPanel.TurnState.TurnThreadID != "t-1" {
		t.Fatalf("expected reusable turn state preserved")
	}

	ctxBlind := BuildTurnContext(session, blindPhase, testParticipants()[0], state, nil, nil, history, nil)
	if ctxBlind.RecentTurns != nil {
		t.Fatalf("expected nil RecentTurns during blind parallel")
	}
}

func TestTwin002DirectRebuttalOpponentProperty(t *testing.T) {
	fn := func(nParts uint8, nEvents uint8, rawOpp string) bool {
		count := int(nParts%5) + 2
		participants := make([]domain.Participant, count)
		for i := range count {
			participants[i] = domain.Participant{
				ID:   fmt.Sprintf("p-%d", i),
				Name: fmt.Sprintf("Speaker %d", i),
				Role: domain.RolePresenter,
			}
		}
		speakerID := participants[0].ID
		evCount := int(nEvents % 6)
		events := make([]domain.StageEvent, evCount)
		for i := range evCount {
			events[i] = domain.StageEvent{SpeakerID: participants[i%count].ID}
		}
		payload := map[string]any{"opponent_id": rawOpp}
		opp := ResolveRebuttalOpponent(participants, events, speakerID, payload)
		return opp != "" && opp != speakerID
	}
	if err := quick.Check(fn, &quick.Config{MaxCount: 200}); err != nil {
		t.Fatalf("property failed: %v", err)
	}
}

func TestForum003PendingNominationOutsidePanel(t *testing.T) {
	ctx := context.Background()
	store := newMemStore()
	driver := &recordingDriver{
		fn: func(req domain.TurnContext) (domain.SpeechTurn, error) {
			// Deliberately return wrong speaker/target/act to verify app enforces the contract.
			return domain.SpeechTurn{
				SpeakerID: req.Speaker.ID,
				Act:       domain.ActClaim,
				TargetID:  req.Speaker.ID,
				Summary:   "rebuttal summary",
				Body:      "rebuttal body",
			}, nil
		},
	}
	orch := NewOrchestrator(store, driver, nil, &recordingBroadcaster{})

	if _, err := orch.CreateSession(ctx, CreateSessionInput{
		ID:           "s-nom",
		Topic:        "Nomination outside panel",
		Participants: testParticipants(),
		ControlMode:  domain.ModeManualIntervention,
	}); err != nil {
		t.Fatalf("CreateSession: %v", err)
	}

	if _, err := orch.ApplyIntervention(ctx, "s-nom", domain.Intervention{
		Kind:     domain.InterventionSelectSpeaker,
		TargetID: "does-not-exist",
	}); err == nil {
		t.Fatalf("expected error for unknown target_id")
	}

	if _, err := orch.ApplyIntervention(ctx, "s-nom", domain.Intervention{
		Kind:     domain.InterventionDirectRebuttal,
		TargetID: "p-a",
		Payload:  map[string]any{"opponent_id": "p-b"},
		Content:  "check assumption",
	}); err != nil {
		t.Fatalf("ApplyIntervention direct_rebuttal: %v", err)
	}

	snap, err := orch.StepNext(ctx, "s-nom")
	if err != nil {
		t.Fatalf("StepNext: %v", err)
	}
	if snap.Session.CurrentStage != domain.StageKeynote {
		t.Fatalf("expected stage to remain keynote, got %s", snap.Session.CurrentStage)
	}
	if len(snap.StageEvents) != 1 {
		t.Fatalf("expected 1 event, got %d", len(snap.StageEvents))
	}
	ev := snap.StageEvents[0]
	if ev.Stage != domain.StageKeynote || ev.SpeakerID != "p-a" || ev.TargetID != "p-b" || ev.SpeechAct != domain.ActRebuttal {
		t.Fatalf("unexpected event: %+v", ev)
	}
	rt := orch.runtimeFor("s-nom")
	rt.mu.Lock()
	defer rt.mu.Unlock()
	if rt.panelTurnCount != 0 || rt.phaseProduced[domain.ArtifactDiscussionFrame] || rt.phaseProduced[domain.ArtifactDebatePositions] {
		t.Fatalf("non-panel nomination mutated panel/phase counters: panel=%d produced=%v", rt.panelTurnCount, rt.phaseProduced)
	}
	driver.mu.Lock()
	defer driver.mu.Unlock()
	if len(driver.requests) != 1 || driver.requests[0].Phase.Stage != domain.StagePanel {
		t.Fatalf("expected generation request with panel stage, got %+v", driver.requests)
	}
}

func TestForum001ConcurrentSeqAndStepNext(t *testing.T) {
	ctx := context.Background()
	store := newMemStore()
	entered := make(chan struct{}, 4)
	release := make(chan struct{})
	driver := &recordingDriver{
		fn: func(req domain.TurnContext) (domain.SpeechTurn, error) {
			entered <- struct{}{}
			<-release
			return domain.SpeechTurn{
				SpeakerID: req.Speaker.ID,
				Act:       domain.ActFrame,
				Summary:   "ok",
				Body:      "ok",
			}, nil
		},
	}
	orch := NewOrchestrator(store, driver, nil, nil)

	if _, err := orch.CreateSession(ctx, CreateSessionInput{
		ID:           "s-seq",
		Topic:        "Concurrent seq",
		Participants: testParticipants(),
		ControlMode:  domain.ModeManualIntervention,
	}); err != nil {
		t.Fatalf("CreateSession: %v", err)
	}
	if _, err := orch.StartSession(ctx, "s-seq"); err != nil {
		t.Fatalf("StartSession: %v", err)
	}

	var wg sync.WaitGroup
	wg.Add(2)
	for range 2 {
		go func() {
			defer wg.Done()
			if _, err := orch.StepNext(ctx, "s-seq"); err != nil {
				t.Errorf("StepNext: %v", err)
			}
		}()
	}

	// Wait until StepNext is blocked inside GenerateTurn.
	<-entered

	// user_speech must not block on StepNext's GenerateTurn.
	for i := range 3 {
		if _, err := orch.ApplyIntervention(ctx, "s-seq", domain.Intervention{
			Kind:    domain.InterventionUserSpeech,
			Content: fmt.Sprintf("user comment %d", i),
		}); err != nil {
			t.Fatalf("user_speech %d: %v", i, err)
		}
	}

	close(release)
	wg.Wait()

	snap, err := orch.GetSnapshot(ctx, "s-seq")
	if err != nil {
		t.Fatalf("GetSnapshot: %v", err)
	}
	if len(snap.StageEvents) == 0 {
		t.Fatal("expected events")
	}
	for i, ev := range snap.StageEvents {
		want := int64(i + 1)
		if ev.Seq != want {
			t.Fatalf("event[%d].Seq = %d, want %d", i, ev.Seq, want)
		}
	}
}

func TestForum001AutoLoopPacingAndCancel(t *testing.T) {
	ctx := context.Background()
	store := newMemStore()
	driver := &recordingDriver{}
	waited := make(chan time.Duration, 1)
	orch := NewOrchestrator(
		store,
		driver,
		nil,
		nil,
		WithPace(500*time.Millisecond),
		WithWaitFunc(func(_ context.Context, d time.Duration) error {
			waited <- d
			return context.Canceled
		}),
	)
	defer orch.StopAutoLoops()

	if _, err := orch.CreateSession(ctx, CreateSessionInput{
		ID:           "s-pace",
		Topic:        "Pacing",
		Participants: testParticipants(),
		ControlMode:  domain.ModeAuto,
	}); err != nil {
		t.Fatalf("CreateSession: %v", err)
	}
	if _, err := orch.StartSession(ctx, "s-pace"); err != nil {
		t.Fatalf("StartSession: %v", err)
	}

	d := <-waited
	if d != 500*time.Millisecond {
		t.Fatalf("expected wait duration 500ms, got %v", d)
	}
}
