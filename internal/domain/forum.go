package domain

// Stage represents one of the four ordered phases of an AI-Forum session (FORUM-001).
type Stage string

const (
	StageKeynote      Stage = "keynote"
	StagePresentation Stage = "presentation"
	StagePanel        Stage = "panel"
	StageQA           Stage = "qa"
)

// ControlMode represents whether the user intervenes directly or delegates to Auto Mode (FORUM-001).
type ControlMode string

const (
	ModeAuto               ControlMode = "auto_mode"
	ModeManualIntervention ControlMode = "manual_intervention"
)

// OrderedStages returns the canonical four-stage progression of a forum session.
func OrderedStages() []Stage {
	return []Stage{StageKeynote, StagePresentation, StagePanel, StageQA}
}

// CanTransition reports whether advancing from `from` to `to` follows the forum progression.
func CanTransition(from, to Stage) bool {
	switch from {
	case StageKeynote:
		return to == StagePresentation
	case StagePresentation:
		return to == StagePanel
	case StagePanel:
		return to == StageQA
	default:
		return false
	}
}
