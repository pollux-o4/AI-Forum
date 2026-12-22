package domain

import (
	"errors"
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
