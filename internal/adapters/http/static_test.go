package httpadapter

import (
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

func TestStaticAssetsAreCompressedAndCached(t *testing.T) {
	script := strings.Repeat("console.log('forum');", 200)
	handler := spaHandler(fstest.MapFS{
		"index.html":       {Data: []byte("<html></html>")},
		"sw.js":            {Data: []byte(script)},
		"assets/app-ab.js": {Data: []byte(script)},
	})
	for _, tc := range []struct {
		path, accept string
		zipped       bool
		immutable    bool
	}{
		{"/assets/app-ab.js", "br, gzip", true, true},
		{"/assets/app-ab.js", "", false, true},
		{"/assets/app-ab.js", "gzip;q=0", false, true},
		{"/sw.js", "gzip", true, false},
	} {
		req := httptest.NewRequest(http.MethodGet, tc.path, nil)
		req.Header.Set("Accept-Encoding", tc.accept)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		var body io.Reader = rec.Body
		if got := rec.Header().Get("Content-Encoding") == "gzip"; got != tc.zipped {
			t.Fatalf("%s accept=%q: gzip=%v, want %v", tc.path, tc.accept, got, tc.zipped)
		}
		if tc.zipped {
			if rec.Body.Len()*2 > len(script) {
				t.Errorf("%s: %d bytes is not under half of %d", tc.path, rec.Body.Len(), len(script))
			}
			zr, err := gzip.NewReader(rec.Body)
			if err != nil {
				t.Fatal(err)
			}
			body = zr
		}
		if raw, err := io.ReadAll(body); err != nil || string(raw) != script {
			t.Errorf("%s accept=%q: content changed (err=%v)", tc.path, tc.accept, err)
		}
		if got := strings.Contains(rec.Header().Get("Cache-Control"), "immutable"); got != tc.immutable {
			t.Errorf("%s: immutable=%v, want %v", tc.path, got, tc.immutable)
		}
	}
}
