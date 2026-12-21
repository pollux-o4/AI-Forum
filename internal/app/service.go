package app

import "ai-forum/internal/domain"

// HealthStatus summarizes runtime readiness exposed through inbound adapters.
type HealthStatus struct {
	Status string         `json:"status"`
	App    string         `json:"app"`
	Stages []domain.Stage `json:"stages"`
}

// Service is the application core entrypoint wired by the composition root (ADR-0008).
type Service struct{}

func NewService() *Service {
	return &Service{}
}

func (s *Service) Health() HealthStatus {
	return HealthStatus{
		Status: "ok",
		App:    "ai-forum",
		Stages: domain.OrderedStages(),
	}
}
