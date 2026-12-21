package httpadapter

import (
	"encoding/json"
	"io"
	"io/fs"
	"net/http"
	"path"
	"strings"

	"ai-forum/internal/app"
)

// NewHandler wires inbound HTTP/API boundaries and SPA static fallback (ADR-0007, ADR-0008).
func NewHandler(svc *app.Service, staticFS fs.FS) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(svc.Health())
	})
	mux.Handle("/api/", http.NotFoundHandler())
	mux.Handle("/ws/", http.NotFoundHandler())
	mux.Handle("/mcp/", http.NotFoundHandler())
	mux.Handle("/", spaHandler(staticFS))
	return mux
}

func spaHandler(staticFS fs.FS) http.Handler {
	fileServer := http.FileServer(http.FS(staticFS))

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cleanPath := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if cleanPath == "." {
			cleanPath = ""
		}

		if cleanPath != "" {
			if info, err := fs.Stat(staticFS, cleanPath); err == nil && !info.IsDir() {
				fileServer.ServeHTTP(w, r)
				return
			}
			// Do not silently rewrite missing asset requests (e.g. .js/.css) to HTML.
			if strings.Contains(path.Base(cleanPath), ".") {
				http.NotFound(w, r)
				return
			}
		}

		f, err := staticFS.Open("index.html")
		if err != nil {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte("web bundle not built yet: run `mise run build:web` or `mise run dev:web`\n"))
			return
		}
		defer f.Close()

		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = io.Copy(w, f)
	})
}
