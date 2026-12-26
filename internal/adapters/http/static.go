package httpadapter

import (
	"bytes"
	"compress/gzip"
	"io"
	"io/fs"
	"net/http"
	"path"
	"strings"
	"sync"
	"time"
)

// gzipTypes lists text assets worth compressing, with the types browsers require for them.
var gzipTypes = map[string]string{
	".js":  "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".svg": "image/svg+xml",
}

// gzipCache compresses each embedded text asset once; the bundle never changes while running.
type gzipCache struct {
	fsys  fs.FS
	files sync.Map // name -> func() []byte
}

func (c *gzipCache) load(name string) []byte {
	once, _ := c.files.LoadOrStore(name, sync.OnceValue(func() []byte {
		raw, err := fs.ReadFile(c.fsys, name)
		if err != nil {
			return nil
		}
		var buf bytes.Buffer
		zw, _ := gzip.NewWriterLevel(&buf, gzip.BestCompression)
		if _, err := zw.Write(raw); err != nil || zw.Close() != nil {
			return nil
		}
		return buf.Bytes()
	}))
	return once.(func() []byte)()
}

func acceptsGzip(r *http.Request) bool {
	for _, part := range strings.Split(r.Header.Get("Accept-Encoding"), ",") {
		name, params, _ := strings.Cut(strings.TrimSpace(part), ";")
		if strings.EqualFold(strings.TrimSpace(name), "gzip") {
			q := strings.ReplaceAll(params, " ", "")
			return q != "q=0" && !strings.HasPrefix(q, "q=0.0")
		}
	}
	return false
}

// trialMarks tell the trial server apart from the stable one, on screen and on a phone's home screen (ADR-0031).
var trialMarks = map[string]*strings.Replacer{
	"index.html":           strings.NewReplacer("<html ", `<html data-channel="trial" `),
	"manifest.webmanifest": strings.NewReplacer(`"AI-Forum"`, `"AI-Forum 개발용"`),
}

func spaHandler(staticFS fs.FS, trial bool) http.Handler {
	fileServer := http.FileServer(http.FS(staticFS))
	zipped := &gzipCache{fsys: staticFS}
	page := func(w http.ResponseWriter, name, contentType string) error {
		raw, err := fs.ReadFile(staticFS, name)
		if err != nil {
			return err
		}
		text := string(raw)
		if trial {
			text = trialMarks[name].Replace(text)
		}
		w.Header().Set("Content-Type", contentType)
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = io.WriteString(w, text)
		return nil
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cleanPath := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if cleanPath == "." {
			cleanPath = ""
		}

		if cleanPath == "manifest.webmanifest" && page(w, cleanPath, "application/manifest+json") == nil {
			return
		}
		if cleanPath != "" {
			if info, err := fs.Stat(staticFS, cleanPath); err == nil && !info.IsDir() {
				if strings.HasPrefix(cleanPath, "assets/") {
					// Vite puts a content hash in these names, so a cached copy never goes stale.
					w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
				}
				if contentType, ok := gzipTypes[path.Ext(cleanPath)]; ok {
					w.Header().Add("Vary", "Accept-Encoding")
					if acceptsGzip(r) && r.Header.Get("Range") == "" {
						if body := zipped.load(cleanPath); body != nil {
							w.Header().Set("Content-Type", contentType)
							w.Header().Set("Content-Encoding", "gzip")
							http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(body))
							return
						}
					}
				}
				fileServer.ServeHTTP(w, r)
				return
			}
			// Do not silently rewrite missing asset requests (e.g. .js/.css) to HTML.
			if strings.Contains(path.Base(cleanPath), ".") {
				http.NotFound(w, r)
				return
			}
		}

		if page(w, "index.html", "text/html; charset=utf-8") != nil {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte("web bundle not built yet: run `mise run build:web` or `mise run dev:web`\n"))
		}
	})
}
