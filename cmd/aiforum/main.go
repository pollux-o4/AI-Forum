package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"time"

	"ai-forum/internal/adapters/billing"
	httpadapter "ai-forum/internal/adapters/http"
	"ai-forum/internal/adapters/identity"
	"ai-forum/internal/adapters/llm"
	"ai-forum/internal/adapters/mcp"
	"ai-forum/internal/adapters/mock"
	"ai-forum/internal/adapters/sqlite"
	"ai-forum/internal/app"
	"ai-forum/internal/domain"
	"ai-forum/internal/webui"
)

// One caller asking a few times a second is already a loop gone wrong.
const (
	mcpCallsPerSecond = 5
	mcpCallsBurst     = 60
)

func main() {
	addr := flag.String("addr", ":8080", "HTTP listen address")
	dbPath := flag.String("db", "aiforum.db", "SQLite database path")
	pace := flag.Duration("pace", 900*time.Millisecond, "delay between turns in auto mode")
	mcpStdio := flag.Bool("mcp-stdio", false, "serve the expert tools over stdin/stdout, without a server or database")
	freePool := flag.Int("free-pool", 500, "credits all free accounts may spend together per day (0: no cap)")
	personal := flag.Bool("personal", false, "one owner, this PC only, and its own Claude Code or Codex as the AIs (ADR-0028)")
	hosts := flag.String("allow-host", "", "with -personal: other names of this server, separated by commas (pc.example.ts.net:8445)")
	trial := flag.Bool("trial", false, "mark every screen as the trial server, next to a stable one (ADR-0031)")
	flag.Parse()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if *mcpStdio {
		// 전문가 도구만 쓰는 길이라 저장소도 웹 서버도 띄우지 않는다.
		if err := mcp.NewServer(nil).ServeStdio(ctx, os.Stdin, os.Stdout); err != nil && !errors.Is(err, context.Canceled) {
			log.Fatalf("mcp stdio server: %v", err)
		}
		return
	}
	opts := options{addr: *addr, dbPath: *dbPath, pace: *pace, freePool: *freePool, personal: *personal, hosts: *hosts, trial: *trial}
	if err := serve(ctx, opts); err != nil {
		log.Fatal(err)
	}
}

type options struct {
	addr, dbPath string
	pace         time.Duration
	freePool     int
	personal     bool
	hosts        string
	trial        bool
}

func serve(ctx context.Context, opts options) error {
	if err := opts.check(); err != nil {
		return err
	}
	store, err := sqlite.Open(opts.dbPath)
	if err != nil {
		return fmt.Errorf("open sqlite store: %w", err)
	}
	defer func() {
		if err := store.Close(); err != nil {
			log.Printf("close sqlite store: %v", err)
		}
	}()
	payments, err := paymentsFromEnv()
	if err != nil {
		return err
	}

	models := app.EngineCompleter{Demo: mock.Completer{}}
	speakers := app.EngineDriver{Demo: mock.NewDriver()}
	hub := httpadapter.NewHub()
	accounts := app.NewAccounts(store, payments, app.WithFreePool(opts.freePool))
	var ledger app.Ledger = accounts
	roomOptions := []app.RoomsOption{app.WithRoomPlayers(mock.RoomPlayer{Pace: 2 * opts.pace})}
	hosted, names := hostedModels()
	var own *httpadapter.Personal
	if opts.personal {
		mine, err := openPersonal(ctx, accounts, opts.hosts)
		if err != nil {
			return err
		}
		own, ledger = mine.http, app.NoLedger{}
		roomOptions = append(roomOptions, mine.rooms...)
		hosted, names = mine.models, "this PC"
	}
	if hosted != nil {
		models.Hosted = hosted
		speakers.Hosted = app.HostedDriver{Models: hosted, Meter: store}
		log.Printf("AI providers: %s", names)
	}
	analyst := app.NewAnalyst(models, ledger, store)
	guests := app.NewGuestDesk(store, store, speakers)
	orch := app.NewOrchestrator(store, guests, app.DefaultChoreographyTranslator{}, hub,
		app.WithPace(opts.pace), app.WithLedger(ledger), app.WithConcluder(analyst), app.WithAudience(mock.Audience{}))
	defer orch.StopAutoLoops()
	rooms := app.NewRooms(store, hub, roomOptions...)
	defer rooms.Close()
	signIn, remover, err := signInFromEnv()
	if err != nil {
		return err
	}
	identities := app.NewIdentityRemoval(store, remover)
	if remover != nil {
		ctx, stop := context.WithCancel(ctx)
		var running sync.WaitGroup
		running.Go(func() { identities.Run(ctx) })
		defer running.Wait()
		defer stop()
	}
	mcpCalls := app.NewRateLimiter(mcpCallsPerSecond, mcpCallsBurst)
	svc := app.NewServiceWithStore(store)
	svc.SetOrchestrator(orch)

	return listen(ctx, opts.addr, behindProxy(os.Getenv("AIFORUM_CLIENT_IP_HEADER"), httpadapter.NewHandlerWithOptions(svc, webui.DistFS(), httpadapter.HandlerOptions{
		Hub:          hub,
		MCPHandler:   mcp.NewServer(guests, mcp.WithRateLimiter(mcpCalls)),
		Presets:      toPresetDTOs(mock.Presets()),
		BuildLineup:  mock.BuildLineupForTopic,
		Accounts:     accounts,
		Analyst:      analyst,
		Guests:       guests,
		Rooms:        rooms,
		Lobby:        app.NewLobby(orch, rooms, analyst),
		Removal:      app.NewAccountRemoval(store, identities.Wake, orch, rooms),
		RoomMCP:      mcp.NewRoomServer(rooms, mcp.WithRateLimiter(mcpCalls)),
		Identity:     signIn,
		HostedReady:  hosted != nil,
		Trial:        opts.trial,
		Personal:     own,
		RoomStarters: mock.RoomStarters(),
	})))
}

// hostedModels returns a nil interface when no provider is configured.
func hostedModels() (domain.Completer, string) {
	pool := llm.FromEnv(os.Getenv)
	if pool == nil {
		return nil, ""
	}
	return pool, strings.Join(pool.Names(), ", ")
}

// behindProxy restores the visitor's address from the header the host's proxy sets. Without it every
// visitor would share one request limit. The header must be one that visitors cannot set themselves.
func behindProxy(header string, next http.Handler) http.Handler {
	if header == "" {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if ip := r.Header.Get(header); ip != "" {
			r.RemoteAddr = net.JoinHostPort(ip, "0")
		}
		next.ServeHTTP(w, r)
	})
}

// paymentsFromEnv는 설정이 없을 때 nil 포인터가 아니라 nil 인터페이스를 돌려준다.
func paymentsFromEnv() (domain.BillingGateway, error) {
	paddle, err := billing.FromEnv(os.Getenv)
	if err != nil || paddle == nil {
		return nil, err
	}
	return paddle, nil
}

// signInFromEnv returns a nil remover when the server may sign people in but not delete them. Their
// removals then wait in the store until the key is set.
func signInFromEnv() (domain.IdentityProvider, domain.IdentityRemover, error) {
	supabase, err := identity.FromEnv(os.Getenv)
	if err != nil || supabase == nil {
		return nil, nil, err
	}
	remover := supabase.Remover(os.Getenv)
	if remover == nil {
		log.Print("AIFORUM_SUPABASE_SECRET_KEY is not set: identities of deleted accounts stay at the provider")
		return supabase, nil, nil
	}
	return supabase, remover, nil
}

func listen(ctx context.Context, addr string, handler http.Handler) error {
	srv := &http.Server{Handler: handler, ReadHeaderTimeout: 5 * time.Second}
	// 포트 0이면 빈 포트를 고르므로, 실제로 열린 주소를 알린다.
	listener, err := (&net.ListenConfig{}).Listen(ctx, "tcp", addr)
	if err != nil {
		return err
	}
	log.Printf("AI-Forum listening on %s", listener.Addr())

	failed := make(chan error, 1)
	go func() { failed <- srv.Serve(listener) }()
	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
		log.Printf("shutting down AI-Forum...")
		shutdownCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		return srv.Shutdown(shutdownCtx)
	}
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
		})
	}
	return out
}
