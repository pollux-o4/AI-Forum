package app

import "ai-forum/internal/domain"

// DefaultChoreographyTranslator maps semantic SpeechActs to 2D digital twin stage cues (TWIN-001).
type DefaultChoreographyTranslator struct{}

// Translate implements domain.ChoreographyTranslator.
func (DefaultChoreographyTranslator) Translate(turn domain.SpeechTurn, participants []domain.Participant) domain.StageChoreography {
	heatDelta := heatDeltaForAct(turn.Act)
	reactions := make(map[string]string, len(participants))

	for _, p := range participants {
		if p.ID == turn.SpeakerID {
			reactions[p.ID] = "speaking"
			continue
		}
		if turn.TargetID != "" && p.ID == turn.TargetID {
			switch turn.Act {
			case domain.ActRebuttal:
				reactions[p.ID] = "rebuttal_ready"
			case domain.ActQuestion:
				reactions[p.ID] = "surprised"
			case domain.ActConcession, domain.ActSynthesis:
				reactions[p.ID] = "nodding"
			default:
				reactions[p.ID] = "listening"
			}
			continue
		}
		reactions[p.ID] = listenerReactionForAct(turn.Act)
	}

	return domain.StageChoreography{
		SpotlightID: turn.SpeakerID,
		FocusTarget: turn.TargetID,
		HeatDelta:   heatDelta,
		Reactions:   reactions,
	}
}

func heatDeltaForAct(act domain.SpeechAct) int {
	switch act {
	case domain.ActRebuttal:
		return 18
	case domain.ActClaim:
		return 8
	case domain.ActEvidence:
		return 6
	case domain.ActQuestion:
		return 5
	case domain.ActPresent:
		return 4
	case domain.ActAnswer:
		return 4
	case domain.ActFrame:
		return 2
	case domain.ActConcession:
		return -4
	case domain.ActSynthesis:
		return -6
	default:
		return 0
	}
}

func listenerReactionForAct(act domain.SpeechAct) string {
	switch act {
	case domain.ActEvidence:
		return "noting"
	case domain.ActSynthesis:
		return "applauding"
	case domain.ActConcession:
		return "nodding"
	case domain.ActRebuttal:
		return "surprised"
	default:
		return "listening"
	}
}
