package main

import (
	"flag"
	"log"
	"net/http"
	"time"

	httpadapter "ai-forum/internal/adapters/http"
	"ai-forum/internal/adapters/sqlite"
	"ai-forum/internal/app"
	"ai-forum/internal/webui"
)

func main() {
	addr := flag.String("addr", ":8080", "HTTP listen address")
	dbPath := flag.String("db", "aiforum.db", "SQLite database path")
	flag.Parse()

	store, err := sqlite.Open(*dbPath)
	if err != nil {
		log.Fatalf("open sqlite store: %v", err)
	}
	defer func() {
		if err := store.Close(); err != nil {
			log.Printf("close sqlite store: %v", err)
		}
	}()

	svc := app.NewServiceWithStore(store)
	srv := &http.Server{
		Addr:              *addr,
		Handler:           httpadapter.NewHandler(svc, webui.DistFS()),
		ReadHeaderTimeout: 5 * time.Second,
	}

	log.Printf("AI-Forum listening on http://localhost%s", *addr)
	if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatal(err)
	}
}
