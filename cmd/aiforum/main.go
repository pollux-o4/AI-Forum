package main

import (
	"flag"
	"log"
	"net/http"
	"time"

	httpadapter "ai-forum/internal/adapters/http"
	"ai-forum/internal/app"
	"ai-forum/internal/webui"
)

func main() {
	addr := flag.String("addr", ":8080", "HTTP listen address")
	flag.Parse()

	svc := app.NewService()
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
