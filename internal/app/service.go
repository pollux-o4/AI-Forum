package app

import "ai-forum/internal/domain"

// HealthStatus summarizes runtime readiness exposed through inbound adapters.
type HealthStatus struct {
	Status string         `json:"status"`
	App    string         `json:"app"`
	Stages []domain.Stage `json:"stages"`
}

// Service is the application core entrypoint wired by the composition root (ADR-0008).
type Service struct {
	store domain.ForumStore
}

func NewService() *Service {
	return &Service{}
}

// NewServiceWithStore constructs a Service backed by the provided ForumStore.
func NewServiceWithStore(store domain.ForumStore) *Service {
	return &Service{store: store}
}

// Store returns the configured persistence store, or nil if running statelessly.
func (s *Service) Store() domain.ForumStore {
	return s.store
}

func (s *Service) Health() HealthStatus {
	return HealthStatus{
		Status: "ok",
		App:    "ai-forum",
		Stages: domain.OrderedStages(),
	}
}
