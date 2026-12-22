package app

import (
	"context"

	"ai-forum/internal/domain"
)

// EngineDriver sends each turn to the scripted demo or to the hosted models (ADR-0015).
type EngineDriver struct {
	Demo, Hosted domain.AgentDriver
}

// GenerateTurn implements domain.AgentDriver.
func (d EngineDriver) GenerateTurn(ctx context.Context, req domain.TurnContext) (domain.SpeechTurn, error) {
	if !req.Engine.Hosted() {
		return d.Demo.GenerateTurn(ctx, req)
	}
	if d.Hosted == nil {
		return domain.SpeechTurn{}, domain.ErrHostedUnavailable
	}
	return d.Hosted.GenerateTurn(ctx, req)
}

// EngineCompleter is the same choice for structured answers.
type EngineCompleter struct {
	Demo, Hosted domain.Completer
}

// Complete implements domain.Completer.
func (c EngineCompleter) Complete(ctx context.Context, prompt domain.Prompt) (domain.Completion, error) {
	if !prompt.Engine.Hosted() {
		return c.Demo.Complete(ctx, prompt)
	}
	if c.Hosted == nil {
		return domain.Completion{}, domain.ErrHostedUnavailable
	}
	return c.Hosted.Complete(ctx, prompt)
}
