package main

import (
	"context"
	"errors"
	"flag"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	httpadapter "ai-forum/internal/adapters/http"
	"ai-forum/internal/adapters/mcp"
	"ai-forum/internal/adapters/mock"
	"ai-forum/internal/adapters/sqlite"
	"ai-forum/internal/app"
	"ai-forum/internal/domain"
	"ai-forum/internal/webui"
)

func main() {
	addr := flag.String("addr", ":8080", "HTTP listen address")
	dbPath := flag.String("db", "aiforum.db", "SQLite database path")
	pace := flag.Duration("pace", 900*time.Millisecond, "mock agent turn pacing delay")
	mcpStdio := flag.Bool("mcp-stdio", false, "serve MCP over stdin/stdout instead of HTTP")
	flag.Parse()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	store, err := sqlite.Open(*dbPath)
	if err != nil {
		log.Fatalf("open sqlite store: %v", err)
	}
	defer func() {
		if err := store.Close(); err != nil {
			log.Printf("close sqlite store: %v", err)
		}
	}()

	driver := mock.NewDriver()
	hub := httpadapter.NewHub()
	orch := app.NewOrchestrator(store, driver, app.DefaultChoreographyTranslator{}, hub, app.WithPace(*pace))
	defer orch.StopAutoLoops()

	svc := app.NewServiceWithStore(store)
	svc.SetOrchestrator(orch)

	if err := seedDemoSessionIfEmpty(ctx, store, orch); err != nil {
		log.Printf("seed demo session: %v", err)
	}

	facade := &mcpFacade{store: store, orch: orch}
	mcpServer := mcp.NewServer(facade, mcp.WithRateLimiter(mcp.NewRateLimiter(10, 20)))

	if *mcpStdio {
		if err := mcpServer.ServeStdio(ctx, os.Stdin, os.Stdout); err != nil && !errors.Is(err, context.Canceled) {
			log.Fatalf("mcp stdio server: %v", err)
		}
		return
	}

	presets := toPresetDTOs(mock.Presets())
	handler := httpadapter.NewHandlerWithOptions(svc, webui.DistFS(), httpadapter.HandlerOptions{
		Hub:         hub,
		MCPHandler:  mcpServer,
		Presets:     presets,
		BuildLineup: mock.BuildLineupForTopic,
	})

	srv := &http.Server{
		Addr:              *addr,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
	}

	// 포트 0이면 빈 포트를 고르므로, 실제로 열린 주소를 알린다.
	listener, err := (&net.ListenConfig{}).Listen(ctx, "tcp", *addr)
	if err != nil {
		log.Fatal(err)
	}

	errCh := make(chan error, 1)
	go func() {
		log.Printf("AI-Forum listening on %s", listener.Addr())
		if err := srv.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
		close(errCh)
	}()

	select {
	case err := <-errCh:
		if err != nil {
			log.Fatal(err)
		}
	case <-ctx.Done():
		log.Printf("shutting down AI-Forum...")
		orch.StopAutoLoops()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := srv.Shutdown(shutdownCtx); err != nil {
			log.Printf("http shutdown error: %v", err)
		}
	}
}

func seedDemoSessionIfEmpty(ctx context.Context, store domain.ForumStore, orch *app.Orchestrator) error {
	sessions, err := store.ListSessions(ctx)
	if err != nil {
		return err
	}
	if len(sessions) > 0 {
		return nil
	}
	preset, ok := mock.FindPreset("solo-ai-vs-saas")
	if !ok {
		return nil
	}
	frame := preset.DefaultFrame
	_, err = orch.CreateSession(ctx, app.CreateSessionInput{
		ID:           "demo-solo-ai-vs-saas",
		Topic:        preset.Topic,
		Participants: preset.Participants,
		ControlMode:  domain.ModeManualIntervention,
		VenueTheme:   preset.VenueTheme,
		InitialFrame: &frame,
		SeedQaItems:  preset.SeedQaItems,
	})
	return err
}

func toPresetDTOs(presets []mock.Preset) []httpadapter.PresetDTO {
	out := make([]httpadapter.PresetDTO, 0, len(presets))
	for _, p := range presets {
		out = append(out, httpadapter.PresetDTO{
			ID:            p.ID,
			Title:         p.Title,
			Topic:         p.Topic,
			Description:   p.Description,
			VenueTheme:    p.VenueTheme,
			TensionAxes:   p.TensionAxes,
			CoreQuestions: p.CoreQuestions,
			Participants:  p.Participants,
			DefaultFrame:  p.DefaultFrame,
			SeedQaItems:   p.SeedQaItems,
		})
	}
	return out
}

type mcpFacade struct {
	store domain.ForumStore
	orch  *app.Orchestrator
}

func (f *mcpFacade) JoinForum(ctx context.Context, sessionID string, participant domain.Participant) (domain.SessionSnapshot, error) {
	sess, err := f.store.GetSession(ctx, sessionID)
	if err != nil {
		return domain.SessionSnapshot{}, err
	}
	found := false
	for i := range sess.Participants {
		if sess.Participants[i].ID == participant.ID {
			sess.Participants[i] = participant
			found = true
			break
		}
	}
	if !found {
		sess.Participants = append(sess.Participants, participant)
	}
	if err := f.store.SaveSession(ctx, sess); err != nil {
		return domain.SessionSnapshot{}, err
	}
	return f.orch.GetSnapshot(ctx, sessionID)
}

func (f *mcpFacade) GetStageContext(ctx context.Context, sessionID, _ string) (domain.SessionSnapshot, error) {
	return f.orch.GetSnapshot(ctx, sessionID)
}

func (f *mcpFacade) SubmitSpeech(ctx context.Context, sessionID string, event domain.StageEvent) (domain.SessionSnapshot, error) {
	if event.SessionID == "" {
		event.SessionID = sessionID
	}
	if err := f.store.AppendStageEvent(ctx, event); err != nil {
		return domain.SessionSnapshot{}, err
	}
	return f.orch.GetSnapshot(ctx, sessionID)
}

func (f *mcpFacade) SubmitIssueSummary(ctx context.Context, summary domain.IssueSummary) error {
	return f.store.SaveIssueSummary(ctx, summary)
}

func (f *mcpFacade) ListQaBoard(ctx context.Context, sessionID string) ([]domain.QaBoardItem, error) {
	snap, err := f.orch.GetSnapshot(ctx, sessionID)
	if err != nil {
		return nil, err
	}
	return snap.QaItems, nil
}

func (f *mcpFacade) AnswerQaItem(ctx context.Context, sessionID, qaItemID string, answer domain.HigherOrderAnswer) (domain.QaBoardItem, error) {
	return f.orch.AnswerQaItem(ctx, sessionID, qaItemID, answer)
}
