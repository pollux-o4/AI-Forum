package domain

import (
	"cmp"
	"slices"
	"time"
)

// SpaceKind says which screen opens a Space.
type SpaceKind string

// The three things a person can come back to from the lobby (FORUM-010).
const (
	SpaceForum    SpaceKind = "forum"
	SpaceRoom     SpaceKind = "room"
	SpaceAnalysis SpaceKind = "analysis"
)

// Space is one line of the lobby: enough to recognise it and to know whether it needs its owner.
type Space struct {
	Kind  SpaceKind `json:"kind"`
	ID    string    `json:"id"`
	Title string    `json:"title"`
	At    time.Time `json:"at"`              // the last change
	Yours int       `json:"yours,omitempty"` // how many answers it waits for from the owner

	Status SessionStatus `json:"status,omitempty"` // forum
	Stage  Stage         `json:"stage,omitempty"`  // forum
	Venue  VenueTheme    `json:"venue,omitempty"`  // forum
	AIs    []string      `json:"ais,omitempty"`    // room: names
	Open   int           `json:"open,omitempty"`   // room: unfinished asks
	Pick   string        `json:"pick,omitempty"`   // analysis: the recommended option
}

// SortSpaces puts what waits for the owner first, then the latest change.
// Ties break on identity, so a reload never shuffles the list.
func SortSpaces(spaces []Space) {
	slices.SortFunc(spaces, func(a, b Space) int {
		if (a.Yours > 0) != (b.Yours > 0) {
			if a.Yours > 0 {
				return -1
			}
			return 1
		}
		return cmp.Or(b.At.Compare(a.At), cmp.Compare(a.Kind, b.Kind), cmp.Compare(a.ID, b.ID))
	})
}
