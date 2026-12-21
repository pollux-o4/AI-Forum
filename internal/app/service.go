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
	store        domain.ForumStore
	orchestrator *Orchestrator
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

// SetOrchestrator attaches the forum orchestrator to the service.
func (s *Service) SetOrchestrator(o *Orchestrator) {
	s.orchestrator = o
}

// Orchestrator returns the configured forum orchestrator, or nil if unset.
func (s *Service) Orchestrator() *Orchestrator {
	return s.orchestrator
}

func (s *Service) Health() HealthStatus {
	return HealthStatus{
		Status: "ok",
		App:    "ai-forum",
		Stages: domain.OrderedStages(),
	}
}
