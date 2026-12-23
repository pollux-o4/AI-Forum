package httpadapter

import (
	"compress/gzip"
	"net/http"
	"sync"
)

// minGzipBytes leaves short answers alone; they fit in one packet anyway.
const minGzipBytes = 1024

var gzipWriters = sync.Pool{New: func() any {
	zw, _ := gzip.NewWriterLevel(nil, gzip.BestSpeed)
	return zw
}}

// compressed gzips API answers. Forum snapshots repeat keys and names, so most of their size goes.
func compressed(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Add("Vary", "Accept-Encoding")
		if !acceptsGzip(r) || r.Header.Get("Upgrade") != "" {
			next.ServeHTTP(w, r)
			return
		}
		zipped := &gzipResponse{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(zipped, r)
		zipped.finish()
	})
}

// gzipResponse holds the status until the first write shows whether the body is worth compressing.
type gzipResponse struct {
	http.ResponseWriter
	status  int
	started bool
	zw      *gzip.Writer
}

func (g *gzipResponse) Unwrap() http.ResponseWriter { return g.ResponseWriter }

func (g *gzipResponse) WriteHeader(status int) {
	if !g.started {
		g.status = status
	}
}

func (g *gzipResponse) Write(p []byte) (int, error) {
	if !g.started {
		if len(p) >= minGzipBytes {
			g.zw = gzipWriters.Get().(*gzip.Writer)
			g.zw.Reset(g.ResponseWriter)
			g.Header().Set("Content-Encoding", "gzip")
			g.Header().Del("Content-Length")
		}
		g.start()
	}
	if g.zw != nil {
		return g.zw.Write(p)
	}
	return g.ResponseWriter.Write(p)
}

func (g *gzipResponse) start() {
	g.started = true
	g.ResponseWriter.WriteHeader(g.status)
}

func (g *gzipResponse) finish() {
	if !g.started {
		g.start()
	}
	if g.zw != nil {
		_ = g.zw.Close()
		gzipWriters.Put(g.zw)
	}
}
