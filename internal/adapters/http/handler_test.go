package httpadapter_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	httpadapter "ai-forum/internal/adapters/http"
	"ai-forum/internal/app"
)

func TestSPAFallbackAndAPIBoundaries(t *testing.T) {
	staticFS := fstest.MapFS{
		"index.html":        {Data: []byte("<!doctype html><div id='root'>AI-Forum</div>")},
		"assets/app-123.js": {Data: []byte("console.log('ok');")},
	}

	h := httpadapter.NewHandler(app.NewService(), staticFS)

	t.Run("health endpoint returns json", func(t *testing.T) {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
		h.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}
		if !strings.Contains(rec.Body.String(), `"status":"ok"`) {
			t.Fatalf("unexpected body: %s", rec.Body.String())
		}
	})

	t.Run("unknown api route stays 404", func(t *testing.T) {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "/api/unknown", nil)
		h.ServeHTTP(rec, req)

		if rec.Code != http.StatusNotFound {
			t.Fatalf("expected 404, got %d", rec.Code)
		}
	})

	t.Run("nested client route falls back to index.html on refresh", func(t *testing.T) {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "/session/demo-42", nil)
		h.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}
		if !strings.Contains(rec.Body.String(), "AI-Forum") {
			t.Fatalf("expected index.html body, got %s", rec.Body.String())
		}
	})

	t.Run("missing asset returns 404 instead of index.html", func(t *testing.T) {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "/assets/missing.js", nil)
		h.ServeHTTP(rec, req)

		if rec.Code != http.StatusNotFound {
			t.Fatalf("expected 404, got %d", rec.Code)
		}
	})
}
