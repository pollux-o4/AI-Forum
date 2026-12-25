package app

import (
	"context"
	"fmt"

	"ai-forum/internal/domain"
)

// SpaceSource lists what an account owns of one kind. A new kind joins the lobby by implementing it.
type SpaceSource interface {
	Spaces(ctx context.Context, ownerID string) ([]domain.Space, error)
}

// Lobby gathers everything a person can come back to (FORUM-010).
type Lobby struct{ sources []SpaceSource }

// NewLobby constructs a Lobby over the given sources.
func NewLobby(sources ...SpaceSource) *Lobby { return &Lobby{sources: sources} }

// Spaces returns the owner's list in the order the screen shows it.
func (l *Lobby) Spaces(ctx context.Context, ownerID string) ([]domain.Space, error) {
	all := []domain.Space{}
	for _, source := range l.sources {
		some, err := source.Spaces(ctx, ownerID)
		if err != nil {
			return nil, fmt.Errorf("list spaces: %w", err)
		}
		all = append(all, some...)
	}
	domain.SortSpaces(all)
	return all, nil
}
