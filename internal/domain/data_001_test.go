package domain_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"

	"ai-forum/internal/domain"
)

func TestData001SchemaFileAndCoreDefs(t *testing.T) {
	path := filepath.Join("..", "..", "schemas", "forum-protocol.json")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("failed to read schema file %s: %v", path, err)
	}

	var doc struct {
		Schema        string                     `json:"$schema"`
		SchemaVersion string                     `json:"x-schema-version"`
		Defs          map[string]json.RawMessage `json:"$defs"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatalf("failed to parse schema JSON: %v", err)
	}
	if doc.Schema != "https://json-schema.org/draft/2020-12/schema" {
		t.Fatalf("expected Draft 2020-12 schema URI, got %q", doc.Schema)
	}
	if doc.SchemaVersion != domain.SchemaVersion {
		t.Fatalf("expected x-schema-version %q, got %q", domain.SchemaVersion, doc.SchemaVersion)
	}

	requiredDefs := []string{
		// Enums
		"SchemaVersion",
		"Stage",
		"ExecutionMode",
		"ArtifactKey",
		"ControlMode",
		"SessionStatus",
		"ParticipantRole",
		"FrameAuthor",
		"SpeechAct",
		"InterventionKind",
		"QuestionKind",
		"ContributionKind",
		"QaItemStatus",
		"Engine",
		"VenueTheme",
		// Objects
		"PhaseSpec",
		"ForumBlueprint",
		"Perspective",
		"Participant",
		"DiscussionFrame",
		"Evidence",
		"Issue",
		"PresentationArtifact",
		"IssueSummary",
		"ReusableTurnState",
		"StageChoreography",
		"StageEvent",
		"Intervention",
		"AudienceContribution",
		"HigherOrderAnswer",
		"QaBoardItem",
		"ForumProceedings",
		"ForumSession",
		"Criterion",
		"OptionScore",
		"Option",
		"ExpertView",
		"Flip",
		"Decision",
		"SessionSnapshot",
	}
	for _, name := range requiredDefs {
		if _, ok := doc.Defs[name]; !ok {
			t.Errorf("missing required $defs.%s in forum-protocol.json", name)
		}
	}
}

func roundTrip[T any](t *testing.T, name string, in T) T {
	t.Helper()
	data, err := json.Marshal(in)
	if err != nil {
		t.Fatalf("%s marshal failed: %v", name, err)
	}
	var out T
	if err := json.Unmarshal(data, &out); err != nil {
		t.Fatalf("%s unmarshal failed: %v", name, err)
	}
	return out
}

func validTestParticipants() []domain.Participant {
	return []domain.Participant{
		{
			ID:       "p1",
			Name:     "Builder",
			Role:     domain.RolePresenter,
			Subtopic: "Economics",
			Perspective: domain.Perspective{
				Domain:           "Startup",
				Lens:             "pragmatic-builder",
				Stance:           "pro-local",
				ProvocationLevel: 60,
			},
		},
		{
			ID:   "g1",
			Name: "Auditor",
			Role: domain.RoleGuestPanelist,
			Perspective: domain.Perspective{
				Domain:           "Security",
				Lens:             "skeptical-auditor",
				Stance:           "risk-first",
				ProvocationLevel: 80,
			},
		},
	}
}

func TestData001CoreModelRoundTrip(t *testing.T) {
	now := time.Date(2026, 12, 21, 9, 0, 0, 0, time.UTC)

	bp := roundTrip(t, "ForumBlueprint", domain.DefaultStandardForumBlueprint())
	if len(bp.Phases) != 4 {
		t.Fatalf("expected 4 phases after round-trip, got %d", len(bp.Phases))
	}

	participants := roundTrip(t, "Participants", validTestParticipants())
	if len(participants) != 2 || participants[0].Perspective.Lens != "pragmatic-builder" {
		t.Fatalf("unexpected participants after round-trip: %+v", participants)
	}

	frame := domain.DiscussionFrame{
		ID:            "frame-1",
		SessionID:     "sess-1",
		SchemaVersion: domain.SchemaVersion,
		FramedBy:      domain.FrameByUser,
		CoreQuestions: []string{"Can small teams sustain local-first AI forums?"},
		ScopeAndRules: []string{"Cite concrete evidence"},
		Subtopics:     []string{"Economics", "Security"},
		TensionAxes:   []string{"speed vs trust"},
		CreatedAt:     now,
	}
	if err := roundTrip(t, "DiscussionFrame", frame).ValidateEnvelope(); err != nil {
		t.Fatalf("DiscussionFrame envelope invalid after round-trip: %v", err)
	}

	pres := domain.PresentationArtifact{
		ID:            "pres-1",
		SessionID:     "sess-1",
		SchemaVersion: domain.SchemaVersion,
		SpeakerID:     "p1",
		Subtopic:      "Economics",
		Monologue:     "Inference costs dropped steeply.",
		Evidence:      []domain.Evidence{{ID: "ev-1", Summary: "80% lower cost", SourceRef: "bench-2026"}},
		Issues:        []domain.Issue{{ID: "iss-1", Title: "Ops cost", Description: "Maintenance burden", RaisedBy: "p1"}},
		Summary:       "Cost curve favors small teams.",
		CreatedAt:     now,
	}
	if err := roundTrip(t, "PresentationArtifact", pres).ValidateEnvelope(); err != nil {
		t.Fatalf("PresentationArtifact envelope invalid after round-trip: %v", err)
	}

	summary, err := pres.ToIssueSummary("sum-1", "sess-1", now)
	if err != nil {
		t.Fatalf("ToIssueSummary failed: %v", err)
	}
	if err := roundTrip(t, "IssueSummary", summary).Validate(); err != nil {
		t.Fatalf("IssueSummary invalid after round-trip: %v", err)
	}

	turnState := roundTrip(t, "ReusableTurnState", domain.ReusableTurnState{
		ParticipantID: "p1",
		TurnThreadID:  "thread-p1",
		TurnCount:     2,
		MemoryDigest:  "Raised cost issue",
		ActiveClaims:  []string{"claim-1"},
	})
	if turnState.TurnCount != 2 {
		t.Fatalf("unexpected TurnCount: %d", turnState.TurnCount)
	}

	event := domain.StageEvent{
		ID:            "evt-1",
		SessionID:     "sess-1",
		SchemaVersion: domain.SchemaVersion,
		Seq:           1,
		PhaseID:       bp.Phases[0].ID,
		Stage:         domain.StageKeynote,
		SpeakerID:     "p1",
		SpeechAct:     domain.ActFrame,
		Summary:       "Opened forum",
		Body:          "Welcome to the forum.",
		Choreography: &domain.StageChoreography{
			SpotlightID: "p1",
			FocusTarget: "stage",
			HeatDelta:   1,
			Reactions:   map[string]string{"g1": "attentive"},
		},
		TokenCount: 12,
		Timestamp:  now,
	}
	if err := roundTrip(t, "StageEvent", event).Validate(); err != nil {
		t.Fatalf("StageEvent invalid after round-trip: %v", err)
	}
	event.SchemaVersion = "0.0.0"
	if event.Validate() == nil {
		t.Error("StageEvent with an unknown schema_version must be rejected")
	}
	event.SchemaVersion = domain.SchemaVersion

	iv := domain.Intervention{
		ID:            "iv-1",
		SessionID:     "sess-1",
		SchemaVersion: domain.SchemaVersion,
		Kind:          domain.InterventionInjectIssue,
		TargetID:      "p1",
		Content:       "Address auditability",
		Payload:       map[string]any{"priority": "high"},
		Timestamp:     now,
	}
	if err := roundTrip(t, "Intervention", iv).Validate(); err != nil {
		t.Fatalf("Intervention invalid after round-trip: %v", err)
	}

	qa := domain.QaBoardItem{
		ID:            "qa-1",
		SessionID:     "sess-1",
		SchemaVersion: domain.SchemaVersion,
		IssueID:       "iss-1",
		Kind:          domain.QuestionCounterOpinion,
		Prompt:        "What about enterprise compliance?",
		Contributions: []domain.AudienceContribution{
			{ID: "c-1", AuthorID: "aud-1", Kind: domain.ContributionExperience, Body: "SOC2 required", CreatedAt: now.Format(time.RFC3339)},
		},
		Upvotes:       5,
		PriorityScore: 7.5,
		MergedFrom:    []string{"qa-0"},
		Status:        domain.QaStatusAnswered,
		Answer: &domain.HigherOrderAnswer{
			SpeakerID:               "p1",
			ConventionAudit:         "Compliance can be automated",
			TradeoffAnalysis:        "Upfront setup vs recurring risk",
			ElevatedSynthesis:       "Bundle audit logs by default.",
			ReferencedContributions: []string{"c-1"},
			AnsweredAt:              now.Format(time.RFC3339),
		},
		CreatedAt: now.Format(time.RFC3339),
		UpdatedAt: now.Format(time.RFC3339),
	}
	if err := roundTrip(t, "QaBoardItem", qa).Validate(); err != nil {
		t.Fatalf("QaBoardItem invalid after round-trip: %v", err)
	}

	decision, err := domain.Decide("Local-first AI Forums", domain.DecisionDraft{
		Criteria: []domain.Criterion{{ID: "speed", Name: "속도", Weight: 2}, {ID: "trust", Name: "신뢰", Weight: 1}},
		Options: []domain.Option{
			{ID: "local", Title: "로컬", Scores: []domain.OptionScore{{CriterionID: "speed", Score: 4, Reason: "빠르다"}, {CriterionID: "trust", Score: 5, Reason: "데이터가 남는다"}}},
			{ID: "cloud", Title: "클라우드", Scores: []domain.OptionScore{{CriterionID: "speed", Score: 3, Reason: "느리다"}, {CriterionID: "trust", Score: 2, Reason: "외부로 나간다"}}},
		},
		Views: []domain.ExpertView{{Lens: "운영", Summary: "로컬이 낫다"}},
	})
	if err != nil {
		t.Fatalf("Decide failed: %v", err)
	}
	proc := domain.ForumProceedings{
		ID:               "proc-1",
		SessionID:        "sess-1",
		SchemaVersion:    domain.SchemaVersion,
		Topic:            "Local-first AI Forums",
		Frame:            frame,
		KeyEvidence:      pres.Evidence,
		Issues:           pres.Issues,
		Agreements:       []string{"Use SQLite locally"},
		OpenTradeoffs:    []string{"Local vs cloud sync"},
		TopQA:            []domain.QaBoardItem{qa},
		SpinOffSeedTopic: []string{"Multi-node sync"},
		Decision:         &decision,
		CreatedAt:        now,
	}
	if err := roundTrip(t, "ForumProceedings", proc).Validate(); err != nil {
		t.Fatalf("ForumProceedings invalid after round-trip: %v", err)
	}

	session := domain.ForumSession{
		ID:                "sess-1",
		SchemaVersion:     domain.SchemaVersion,
		Topic:             "Local-first AI Forums",
		Blueprint:         bp,
		CurrentPhaseIndex: 0,
		CurrentStage:      domain.StageKeynote,
		ControlMode:       domain.ModeAuto,
		Engine:            domain.EngineStandard,
		VenueTheme:        domain.VenueCyberNeon,
		Status:            domain.StatusRunning,
		Participants:      participants,
		Frame:             &frame,
		Proceedings:       &proc,
		CreatedAt:         now,
		UpdatedAt:         now,
	}
	roundSession := roundTrip(t, "ForumSession", session)
	if err := roundSession.Validate(); err != nil {
		t.Fatalf("ForumSession invalid after round-trip: %v", err)
	}
	if roundSession.Engine != domain.EngineStandard {
		t.Fatalf("expected engine %q after round-trip, got %q", domain.EngineStandard, roundSession.Engine)
	}
	if roundTrip(t, "ForumProceedings with decision", proc).Decision == nil {
		t.Fatal("decision must survive the round-trip")
	}
	// Recordings written before engine existed carry no key and must still load as valid sessions.
	var legacy domain.ForumSession
	legacyJSON := []byte(`{"id":"sess-old"}`)
	if err := json.Unmarshal(legacyJSON, &legacy); err != nil || legacy.Engine.Hosted() {
		t.Fatalf("legacy session without engine must decode as a demo session: %v", err)
	}
	if roundSession.VenueTheme != domain.VenueCyberNeon {
		t.Fatalf("expected venue_theme %q after round-trip, got %q", domain.VenueCyberNeon, roundSession.VenueTheme)
	}

	snap := domain.SessionSnapshot{
		Session:        session,
		Frame:          &frame,
		IssueSummaries: []domain.IssueSummary{summary},
		StageEvents:    []domain.StageEvent{event},
		QaItems:        []domain.QaBoardItem{qa},
		Proceedings:    &proc,
	}
	roundTrip(t, "SessionSnapshot", snap)
}

func TestData001ValidationRejections(t *testing.T) {
	now := time.Date(2026, 12, 21, 9, 0, 0, 0, time.UTC)
	bp := domain.DefaultStandardForumBlueprint()

	// Invalid stage transition & missing required phase artifact
	if err := bp.ValidateAdvance(0, 1, map[domain.ArtifactKey]bool{}, false); err == nil {
		t.Error("expected missing required artifact rejection")
	}
	if domain.CanTransition(domain.StageKeynote, domain.StagePanel) {
		t.Error("expected invalid stage transition keynote -> panel to be rejected")
	}

	// Base valid session
	baseSession := domain.ForumSession{
		ID:                "sess-1",
		SchemaVersion:     domain.SchemaVersion,
		Topic:             "Topic",
		Blueprint:         bp,
		CurrentPhaseIndex: 0,
		CurrentStage:      domain.StageKeynote,
		ControlMode:       domain.ModeAuto,
		Status:            domain.StatusRunning,
		Participants:      validTestParticipants(),
		CreatedAt:         now,
		UpdatedAt:         now,
	}

	t.Run("session rejections", func(t *testing.T) {
		bad := baseSession
		bad.ID = ""
		if err := bad.Validate(); err == nil {
			t.Error("expected empty session id rejection")
		}

		bad = baseSession
		bad.SchemaVersion = "0.0.1"
		if err := bad.Validate(); err == nil {
			t.Error("expected bad schema_version rejection")
		}

		bad = baseSession
		bad.CurrentPhaseIndex = 99
		if err := bad.Validate(); err == nil {
			t.Error("expected out-of-range phase index rejection")
		}

		bad = baseSession
		bad.CurrentStage = domain.StageQA
		if err := bad.Validate(); err == nil {
			t.Error("expected mismatched current_stage rejection")
		}

		bad = baseSession
		bad.ControlMode = "invalid"
		if err := bad.Validate(); err == nil {
			t.Error("expected invalid control_mode rejection")
		}

		bad = baseSession
		bad.Status = "invalid"
		if err := bad.Validate(); err == nil {
			t.Error("expected invalid status rejection")
		}

		bad = baseSession
		bad.VenueTheme = "unknown_venue"
		if err := bad.Validate(); err == nil {
			t.Error("expected invalid venue_theme rejection")
		}

		bad = baseSession
		bad.Participants = []domain.Participant{
			{ID: "p1", Name: "A", Role: domain.RolePresenter, Perspective: domain.Perspective{Lens: "same"}},
			{ID: "p2", Name: "B", Role: domain.RoleGuestPanelist, Perspective: domain.Perspective{Lens: "SAME"}},
		}
		if err := bad.Validate(); err == nil {
			t.Error("expected single-lens echo chamber rejection (forum_003)")
		}

		bad = baseSession
		bad.CreatedAt = time.Time{}
		if err := bad.Validate(); err == nil {
			t.Error("expected zero created_at rejection")
		}
	})

	t.Run("issue summary rejections", func(t *testing.T) {
		valid := domain.IssueSummary{
			ID:            "s1",
			SessionID:     "sess-1",
			SchemaVersion: domain.SchemaVersion,
			SpeakerID:     "p1",
			Subtopic:      "Sub",
			Summary:       "Summary",
			Evidence:      []domain.Evidence{{ID: "e1", Summary: "Ev"}},
			Issues:        []domain.Issue{{ID: "i1", Title: "Iss", RaisedBy: "p1"}},
			CreatedAt:     now,
		}
		if err := valid.Validate(); err != nil {
			t.Fatalf("expected valid summary, got %v", err)
		}
		bad := valid
		bad.Summary = ""
		if err := bad.Validate(); err == nil {
			t.Error("expected empty summary rejection")
		}
		bad = valid
		bad.Evidence = nil
		if err := bad.Validate(); err == nil {
			t.Error("expected missing evidence rejection")
		}
		bad = valid
		bad.Issues = nil
		if err := bad.Validate(); err == nil {
			t.Error("expected missing issues rejection")
		}
	})

	t.Run("qa and intervention rejections", func(t *testing.T) {
		badQa := domain.QaBoardItem{
			ID:      "qa-1",
			Kind:    domain.QuestionDeeper,
			Prompt:  "Prompt",
			Upvotes: -1,
		}
		if err := badQa.Validate(); err == nil {
			t.Error("expected negative upvotes rejection")
		}
		badQa.Upvotes = 1
		badQa.Status = "unknown"
		if err := badQa.Validate(); err == nil {
			t.Error("expected invalid QaItemStatus rejection")
		}

		badIv := domain.Intervention{
			ID:            "iv-1",
			SessionID:     "sess-1",
			SchemaVersion: domain.SchemaVersion,
			Kind:          "invalid_kind",
			Timestamp:     now,
		}
		if err := badIv.Validate(); err == nil {
			t.Error("expected invalid InterventionKind rejection")
		}

	})
}
