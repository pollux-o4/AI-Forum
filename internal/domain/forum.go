package domain

import (
	"errors"
	"strings"
	"time"
)

// Stage identifies the role of a phase inside a ForumBlueprint (FORUM-001, FORUM-003).
type Stage string

const (
	StageKeynote      Stage = "keynote"
	StagePresentation Stage = "presentation"
	StagePanel        Stage = "panel"
	StageQA           Stage = "qa"
)

// ExecutionMode governs how AI participants generate outputs within a phase (ADR-0009).
type ExecutionMode string

const (
	ExecSequential       ExecutionMode = "sequential"
	ExecBlindParallel    ExecutionMode = "blind_parallel"
	ExecInteractiveBoard ExecutionMode = "interactive_debate"
	ExecBoardPrioritized ExecutionMode = "board_prioritized"
)

// ArtifactKey names a structured output required before leaving a phase (FORUM-001).
type ArtifactKey string

const (
	ArtifactDiscussionFrame      ArtifactKey = "discussion_frame"
	ArtifactPresentationEvidence ArtifactKey = "presentation_evidence"
	ArtifactDebatePositions      ArtifactKey = "debate_positions"
	ArtifactQAAnswers            ArtifactKey = "qa_answers"
	ArtifactProceedings          ArtifactKey = "proceedings"
)

// ControlMode represents whether the user intervenes directly or delegates to Auto Mode (FORUM-001).
type ControlMode string

const (
	ModeAuto               ControlMode = "auto_mode"
	ModeManualIntervention ControlMode = "manual_intervention"
)

// SpeechAct tags the semantic intent of an utterance for choreography and analysis (TWIN-001).
type SpeechAct string

const (
	ActFrame      SpeechAct = "frame"
	ActPresent    SpeechAct = "present"
	ActClaim      SpeechAct = "claim"
	ActRebuttal   SpeechAct = "rebuttal"
	ActEvidence   SpeechAct = "evidence"
	ActQuestion   SpeechAct = "question"
	ActSynthesis  SpeechAct = "synthesis"
	ActConcession SpeechAct = "concession"
	ActAnswer     SpeechAct = "answer"
)

// InterventionKind enumerates user actions that steer or reshape a live forum (FORUM-003).
type InterventionKind string

const (
	InterventionPause          InterventionKind = "pause"
	InterventionResume         InterventionKind = "resume"
	InterventionSelectSpeaker  InterventionKind = "select_speaker"
	InterventionInjectIssue    InterventionKind = "inject_issue"
	InterventionSummonGuest    InterventionKind = "summon_guest"
	InterventionDirectRebuttal InterventionKind = "direct_rebuttal"
	InterventionAdjustTone     InterventionKind = "adjust_tone"
	InterventionInsertPhase    InterventionKind = "insert_phase"
	InterventionAdvancePhase   InterventionKind = "advance_phase"
	InterventionUserSpeech     InterventionKind = "user_speech"
)

// PhaseSpec defines one step in an extensible ForumBlueprint (ADR-0009).
type PhaseSpec struct {
	ID               string        `json:"id"`
	Stage            Stage         `json:"stage"`
	Title            string        `json:"title"`
	Purpose          string        `json:"purpose"`
	ExecutionMode    ExecutionMode `json:"execution_mode"`
	RequiredArtifact ArtifactKey   `json:"required_artifact"`
	AllowDynamicNext bool          `json:"allow_dynamic_next"`
}

// ForumBlueprint defines the ordered phase pipeline of a forum session.
// Standard 4-stage forum is the default preset; users can extend or insert phases dynamically.
type ForumBlueprint struct {
	ID     string      `json:"id"`
	Name   string      `json:"name"`
	Phases []PhaseSpec `json:"phases"`
}

// FrameAuthor identifies who established the opening discussion frame (FORUM-001).
type FrameAuthor string

const (
	FrameByUser           FrameAuthor = "user"
	FrameByModeratorAI    FrameAuthor = "moderator_ai"
	FrameByKeynoteSpeaker FrameAuthor = "keynote_speaker"
)

// DiscussionFrame is the mandatory output of the opening keynote (FORUM-001).
// Either a human user or the moderator AI (or keynote speaker) establishes the big picture.
type DiscussionFrame struct {
	ID            string      `json:"id,omitempty"`
	SessionID     string      `json:"session_id,omitempty"`
	SchemaVersion string      `json:"schema_version,omitempty"`
	FramedBy      FrameAuthor `json:"framed_by"`
	CoreQuestions []string    `json:"core_questions"`
	ScopeAndRules []string    `json:"scope_and_rules"`
	Subtopics     []string    `json:"subtopics"`
	TensionAxes   []string    `json:"tension_axes"`
	CreatedAt     time.Time   `json:"created_at,omitempty"`
}

// Validate checks that the opening frame declares a valid author and at least one core question.
func (f DiscussionFrame) Validate() error {
	switch f.FramedBy {
	case FrameByUser, FrameByModeratorAI, FrameByKeynoteSpeaker:
	default:
		return errors.New("discussion frame must be authored by user, moderator_ai, or keynote_speaker")
	}
	if len(f.CoreQuestions) == 0 {
		return errors.New("discussion frame requires at least one core question")
	}
	return nil
}

// ValidateEnvelope validates the semantic frame plus DATA-001 persistence envelope fields.
func (f DiscussionFrame) ValidateEnvelope() error {
	if err := f.Validate(); err != nil {
		return err
	}
	if strings.TrimSpace(f.ID) == "" || strings.TrimSpace(f.SessionID) == "" {
		return errors.New("discussion frame requires id and session_id")
	}
	if f.SchemaVersion != SchemaVersion {
		return errors.New("discussion frame schema_version must be " + SchemaVersion)
	}
	if f.CreatedAt.IsZero() {
		return errors.New("discussion frame requires non-zero created_at")
	}
	return nil
}

// Evidence captures concrete data or reasoning surfaced during presentations or debate.
type Evidence struct {
	ID        string `json:"id"`
	Summary   string `json:"summary"`
	SourceRef string `json:"source_ref,omitempty"`
}

// Issue represents a core contention point carried forward into panel debate and Q&A.
type Issue struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description"`
	RaisedBy    string `json:"raised_by"`
}

// PresentationArtifact models the two distinct segments of an expert presentation (FORUM-001):
// 1) Monologue (uninterrupted expert delivery on a specialized subtopic), and
// 2) Core Evidence & Issues (structured foundation for panel debate).
type PresentationArtifact struct {
	ID            string     `json:"id,omitempty"`
	SessionID     string     `json:"session_id,omitempty"`
	SchemaVersion string     `json:"schema_version,omitempty"`
	SpeakerID     string     `json:"speaker_id"`
	Subtopic      string     `json:"subtopic"`
	Monologue     string     `json:"monologue"`
	Evidence      []Evidence `json:"evidence"`
	Issues        []Issue    `json:"issues"`
	Summary       string     `json:"summary,omitempty"`
	CreatedAt     time.Time  `json:"created_at,omitempty"`
}

// Validate enforces that both the monologue segment and the core data/issue segment exist.
func (p PresentationArtifact) Validate() error {
	if p.SpeakerID == "" || p.Subtopic == "" {
		return errors.New("presentation requires speaker_id and subtopic")
	}
	if p.Monologue == "" {
		return errors.New("presentation requires monologue segment")
	}
	if len(p.Evidence) == 0 || len(p.Issues) == 0 {
		return errors.New("presentation requires both core evidence and raised issues")
	}
	return nil
}

// ValidateEnvelope validates the presentation segments plus DATA-001 persistence envelope fields.
func (p PresentationArtifact) ValidateEnvelope() error {
	if err := p.Validate(); err != nil {
		return err
	}
	if strings.TrimSpace(p.ID) == "" || strings.TrimSpace(p.SessionID) == "" {
		return errors.New("presentation requires id and session_id")
	}
	if p.SchemaVersion != SchemaVersion {
		return errors.New("presentation schema_version must be " + SchemaVersion)
	}
	if p.CreatedAt.IsZero() {
		return errors.New("presentation requires non-zero created_at")
	}
	return nil
}

// ToIssueSummary converts a validated PresentationArtifact into a compact IssueSummary handoff.
func (p PresentationArtifact) ToIssueSummary(id, sessionID string, now time.Time) (IssueSummary, error) {
	if err := p.Validate(); err != nil {
		return IssueSummary{}, err
	}
	summary := strings.TrimSpace(p.Summary)
	if summary == "" {
		summary = strings.TrimSpace(p.Monologue)
	}
	out := IssueSummary{
		ID:            id,
		SessionID:     sessionID,
		SchemaVersion: SchemaVersion,
		SpeakerID:     p.SpeakerID,
		Subtopic:      p.Subtopic,
		Summary:       summary,
		Evidence:      p.Evidence,
		Issues:        p.Issues,
		CreatedAt:     now,
	}
	if err := out.Validate(); err != nil {
		return IssueSummary{}, err
	}
	return out, nil
}

// ReusableTurnState preserves an expert AI's turn thread and compressed memory across phases (COST-001).
type ReusableTurnState struct {
	ParticipantID string   `json:"participant_id"`
	TurnThreadID  string   `json:"turn_thread_id"`
	TurnCount     int      `json:"turn_count"`
	MemoryDigest  string   `json:"memory_digest"`
	ActiveClaims  []string `json:"active_claims,omitempty"`
}

// Reuse advances the expert's reusable turn state without resetting its thread identity.
func (s *ReusableTurnState) Reuse(digest string, newClaim string) {
	s.TurnCount++
	if digest != "" {
		s.MemoryDigest = digest
	}
	if newClaim != "" {
		s.ActiveClaims = append(s.ActiveClaims, newClaim)
	}
}

// Intervention captures a live user command to steer the forum without breaking session state.
type Intervention struct {
	ID            string           `json:"id"`
	SessionID     string           `json:"session_id,omitempty"`
	SchemaVersion string           `json:"schema_version,omitempty"`
	Kind          InterventionKind `json:"kind"`
	TargetID      string           `json:"target_id,omitempty"`
	Content       string           `json:"content,omitempty"`
	ToneOffset    int              `json:"tone_offset,omitempty"`
	Payload       map[string]any   `json:"payload,omitempty"`
	Timestamp     time.Time        `json:"timestamp,omitempty"`
}

// Validate checks DATA-001 invariants for an Intervention.
func (iv Intervention) Validate() error {
	if strings.TrimSpace(iv.ID) == "" || strings.TrimSpace(iv.SessionID) == "" {
		return errors.New("intervention requires id and session_id")
	}
	if iv.SchemaVersion != SchemaVersion {
		return errors.New("intervention schema_version must be " + SchemaVersion)
	}
	switch iv.Kind {
	case InterventionPause,
		InterventionResume,
		InterventionSelectSpeaker,
		InterventionInjectIssue,
		InterventionSummonGuest,
		InterventionDirectRebuttal,
		InterventionAdjustTone,
		InterventionInsertPhase,
		InterventionAdvancePhase,
		InterventionUserSpeech:
	default:
		return errors.New("unsupported intervention kind: " + string(iv.Kind))
	}
	if iv.Timestamp.IsZero() {
		return errors.New("intervention requires non-zero timestamp")
	}
	return nil
}

// StageChoreography translates a semantic speech act into 2D digital twin cues (TWIN-001).
type StageChoreography struct {
	SpotlightID string            `json:"spotlight_id"`
	FocusTarget string            `json:"focus_target,omitempty"`
	HeatDelta   int               `json:"heat_delta"`
	Reactions   map[string]string `json:"reactions,omitempty"`
}

// ForumProceedings is the structured knowledge artifact generated at the end of a session (FORUM-003).
type ForumProceedings struct {
	ID               string          `json:"id,omitempty"`
	SessionID        string          `json:"session_id"`
	SchemaVersion    string          `json:"schema_version,omitempty"`
	Topic            string          `json:"topic"`
	Frame            DiscussionFrame `json:"frame"`
	KeyEvidence      []Evidence      `json:"key_evidence"`
	Issues           []Issue         `json:"issues,omitempty"`
	Agreements       []string        `json:"agreements"`
	OpenTradeoffs    []string        `json:"open_tradeoffs"`
	TopQA            []QaBoardItem   `json:"top_qa,omitempty"`
	SpinOffSeedTopic []string        `json:"spinoff_seed_topics"`
	CreatedAt        time.Time       `json:"created_at,omitempty"`
}

// Validate checks DATA-001 invariants for ForumProceedings.
func (fp ForumProceedings) Validate() error {
	if strings.TrimSpace(fp.ID) == "" || strings.TrimSpace(fp.SessionID) == "" {
		return errors.New("proceedings requires id and session_id")
	}
	if fp.SchemaVersion != SchemaVersion {
		return errors.New("proceedings schema_version must be " + SchemaVersion)
	}
	if strings.TrimSpace(fp.Topic) == "" {
		return errors.New("proceedings requires topic")
	}
	if err := fp.Frame.Validate(); err != nil {
		return err
	}
	if fp.CreatedAt.IsZero() {
		return errors.New("proceedings requires non-zero created_at")
	}
	return nil
}

// ToMarkdown exports ForumProceedings as structured Korean Markdown (FORUM-003).
func (fp ForumProceedings) ToMarkdown() string {
	var b strings.Builder
	b.WriteString("# AI-Forum 회의록: " + fp.Topic + "\n\n")
	b.WriteString("## 1. 개회 프레임 (DiscussionFrame)\n")
	if fp.Frame.FramedBy != "" {
		b.WriteString("- 작성 주체: `" + string(fp.Frame.FramedBy) + "`\n")
	}
	for _, q := range fp.Frame.CoreQuestions {
		b.WriteString("- 핵심 질문: " + q + "\n")
	}
	for _, axis := range fp.Frame.TensionAxes {
		b.WriteString("- 긴장 축: " + axis + "\n")
	}
	b.WriteString("\n## 2. 핵심 근거 데이터\n")
	if len(fp.KeyEvidence) == 0 {
		b.WriteString("- (기록된 근거 없음)\n")
	}
	for _, ev := range fp.KeyEvidence {
		b.WriteString("- **" + ev.ID + "**: " + ev.Summary)
		if ev.SourceRef != "" {
			b.WriteString(" (" + ev.SourceRef + ")")
		}
		b.WriteString("\n")
	}
	b.WriteString("\n## 3. 도출 쟁점\n")
	if len(fp.Issues) == 0 {
		b.WriteString("- (기록된 쟁점 없음)\n")
	}
	for _, iss := range fp.Issues {
		b.WriteString("- **" + iss.Title + "** (`" + iss.ID + "`): " + iss.Description + "\n")
	}
	b.WriteString("\n## 4. 합의점\n")
	if len(fp.Agreements) == 0 {
		b.WriteString("- (기록된 합의 없음)\n")
	}
	for _, ag := range fp.Agreements {
		b.WriteString("- " + ag + "\n")
	}
	b.WriteString("\n## 5. 미해결 트레이드오프\n")
	if len(fp.OpenTradeoffs) == 0 {
		b.WriteString("- (기록된 트레이드오프 없음)\n")
	}
	for _, tr := range fp.OpenTradeoffs {
		b.WriteString("- " + tr + "\n")
	}
	b.WriteString("\n## 6. 상위 Q&A 및 고차원 답변\n")
	if len(fp.TopQA) == 0 {
		b.WriteString("- (기록된 Q&A 없음)\n")
	}
	for _, qa := range fp.TopQA {
		b.WriteString("### Q. " + qa.Prompt + "\n")
		if qa.Answer != nil {
			if qa.Answer.ConventionAudit != "" {
				b.WriteString("- **통념/휴리스틱 검증**: " + qa.Answer.ConventionAudit + "\n")
			}
			if qa.Answer.TradeoffAnalysis != "" {
				b.WriteString("- **트레이드오프 분석**: " + qa.Answer.TradeoffAnalysis + "\n")
			}
			b.WriteString("- **고차원 종합 해법**: " + qa.Answer.ElevatedSynthesis + "\n")
		}
		b.WriteString("\n")
	}
	b.WriteString("## 7. 후속 포럼(Spin-off) 씨앗 주제\n")
	if len(fp.SpinOffSeedTopic) == 0 {
		b.WriteString("- (제안된 후속 주제 없음)\n")
	}
	for _, seed := range fp.SpinOffSeedTopic {
		b.WriteString("- " + seed + "\n")
	}
	return b.String()
}

// DefaultStandardForumBlueprint returns the canonical 4-stage forum blueprint with required artifacts
// and blind-parallel presentations to prevent echo-chamber bias (FORUM-001, FORUM-003).
func DefaultStandardForumBlueprint() ForumBlueprint {
	return ForumBlueprint{
		ID:   "standard-forum",
		Name: "표준 4단계 포럼",
		Phases: []PhaseSpec{
			{
				ID:               "opening-keynote",
				Stage:            StageKeynote,
				Title:            "개회 · 기조연설",
				Purpose:          "논의의 큰 틀(핵심 질문·범위·세부 트랙·긴장 축) 설정",
				ExecutionMode:    ExecSequential,
				RequiredArtifact: ArtifactDiscussionFrame,
				AllowDynamicNext: true,
			},
			{
				ID:               "expert-presentations",
				Stage:            StagePresentation,
				Title:            "발표",
				Purpose:          "각 전문가가 세부 주제에 대해 병렬 독립 발산하여 핵심 데이터와 쟁점 제시",
				ExecutionMode:    ExecBlindParallel,
				RequiredArtifact: ArtifactPresentationEvidence,
				AllowDynamicNext: true,
			},
			{
				ID:               "panel-debate",
				Stage:            StagePanel,
				Title:            "패널 토의",
				Purpose:          "발표자와 초청 패널이 핵심 쟁점에 대해 교차 반박·질의·수렴",
				ExecutionMode:    ExecInteractiveBoard,
				RequiredArtifact: ArtifactDebatePositions,
				AllowDynamicNext: true,
			},
			{
				ID:               "audience-qa",
				Stage:            StageQA,
				Title:            "청중 질의응답",
				Purpose:          "청중 보드의 경험·대안 덧붙이기와 upvote 우선순위화로 걸러진 핵심 쟁점 답변",
				ExecutionMode:    ExecBoardPrioritized,
				RequiredArtifact: ArtifactQAAnswers,
				AllowDynamicNext: true,
			},
		},
	}
}

// OrderedStages returns the canonical four-stage progression of the standard blueprint.
func OrderedStages() []Stage {
	bp := DefaultStandardForumBlueprint()
	stages := make([]Stage, len(bp.Phases))
	for i, phase := range bp.Phases {
		stages[i] = phase.Stage
	}
	return stages
}

// InsertPhase inserts a dynamic phase (e.g. supplemental presentation or 2nd panel round)
// immediately after `afterIndex`, preserving extensibility without breaking prior history.
func (bp ForumBlueprint) InsertPhase(afterIndex int, spec PhaseSpec) (ForumBlueprint, error) {
	if afterIndex < 0 || afterIndex >= len(bp.Phases) {
		return bp, errors.New("phase insertion index out of range")
	}
	if !bp.Phases[afterIndex].AllowDynamicNext {
		return bp, errors.New("current phase does not allow dynamic phase insertion")
	}
	if spec.ID == "" || spec.Stage == "" {
		return bp, errors.New("inserted phase requires id and stage")
	}
	next := make([]PhaseSpec, 0, len(bp.Phases)+1)
	next = append(next, bp.Phases[:afterIndex+1]...)
	next = append(next, spec)
	next = append(next, bp.Phases[afterIndex+1:]...)
	bp.Phases = next
	return bp, nil
}

// ValidateAdvance checks whether the session may move from `currentIndex` to `nextIndex`.
// Unless `userOverride` is true, the current phase's required artifact must be present (FORUM-001).
func (bp ForumBlueprint) ValidateAdvance(
	currentIndex int,
	nextIndex int,
	produced map[ArtifactKey]bool,
	userOverride bool,
) error {
	if currentIndex < 0 || currentIndex >= len(bp.Phases) {
		return errors.New("current phase index out of range")
	}
	if nextIndex != currentIndex+1 || nextIndex >= len(bp.Phases) {
		return errors.New("phase transition must advance to the immediate next phase")
	}
	req := bp.Phases[currentIndex].RequiredArtifact
	if !userOverride && req != "" && !produced[req] {
		return errors.New("missing required phase artifact: " + string(req))
	}
	return nil
}

// CanTransition reports whether advancing from `from` to `to` follows the default 4-stage progression.
func CanTransition(from, to Stage) bool {
	stages := OrderedStages()
	for i := 0; i < len(stages)-1; i++ {
		if stages[i] == from && stages[i+1] == to {
			return true
		}
	}
	return false
}
