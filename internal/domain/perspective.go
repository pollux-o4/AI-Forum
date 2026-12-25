package domain

import (
	"errors"
	"fmt"
	"strings"
)

// ParticipantRole separates presenters from external guest panelists and audience voices (ADR-0009).
type ParticipantRole string

const (
	RoleKeynoteSpeaker ParticipantRole = "keynote_speaker"
	RolePresenter      ParticipantRole = "presenter"
	RoleGuestPanelist  ParticipantRole = "guest_panelist"
	RoleModerator      ParticipantRole = "moderator"
	RoleAudience       ParticipantRole = "audience"
)

// Perspective defines an agent's distinct viewpoint to prevent echo-chamber convergence (FORUM-003).
type Perspective struct {
	Domain           string `json:"domain"`
	Lens             string `json:"lens"`
	Stance           string `json:"stance"`
	ProvocationLevel int    `json:"provocation_level"` // 0 (conservative) .. 100 (provocative)
}

// Participant models an AI or human actor on the digital twin forum stage.
type Participant struct {
	ID          string          `json:"id"`
	Name        string          `json:"name"`
	Role        ParticipantRole `json:"role"`
	Subtopic    string          `json:"subtopic,omitempty"`
	Perspective Perspective     `json:"perspective"`
}

// MaxParticipants is how many speakers one stage seats.
const MaxParticipants = 12

// ValidateLineupDiversity ensures speakers and panelists carry at least two distinct analytical lenses
// so multi-agent discussions do not collapse into repetitive agreement (FORUM-003).
func ValidateLineupDiversity(participants []Participant) error {
	if len(participants) > MaxParticipants {
		return fmt.Errorf("연사는 %d명까지 참여할 수 있어요. (invalid)", MaxParticipants)
	}
	lenses := make(map[string]struct{})
	seenIDs := make(map[string]struct{})
	activeDebaters := 0

	for _, p := range participants {
		if strings.TrimSpace(p.ID) == "" || strings.TrimSpace(p.Name) == "" {
			return errors.New("participant id and name are required")
		}
		if _, dup := seenIDs[p.ID]; dup {
			return errors.New("duplicate participant id: " + p.ID)
		}
		seenIDs[p.ID] = struct{}{}

		if p.Perspective.ProvocationLevel < 0 || p.Perspective.ProvocationLevel > 100 {
			return errors.New("provocation_level must be between 0 and 100")
		}

		if p.Role == RolePresenter || p.Role == RoleGuestPanelist {
			activeDebaters++
			normLens := strings.ToLower(strings.TrimSpace(p.Perspective.Lens))
			if normLens == "" {
				return errors.New("presenter and guest panelist must declare a perspective lens")
			}
			lenses[normLens] = struct{}{}
		}
	}

	if activeDebaters < 2 {
		return errors.New("forum requires at least 2 presenters or guest panelists")
	}
	if len(lenses) < 2 {
		return errors.New("echo chamber prevented: lineup must include at least 2 distinct perspective lenses")
	}
	return nil
}
