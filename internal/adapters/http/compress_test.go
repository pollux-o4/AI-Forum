package httpadapter

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestPerf001LongAnswersAreCompressedAndReadTheSame(t *testing.T) {
	long, short := bytes.Repeat([]byte("같은 말 "), 1000), []byte("짧은 답")
	for _, body := range [][]byte{long, short} {
		rec := httptest.NewRecorder()
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/x", nil)
		req.Header.Set("Accept-Encoding", "gzip")
		compressed(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write(body)
		})).ServeHTTP(rec, req)

		var got io.Reader = rec.Body
		if zipped := rec.Header().Get("Content-Encoding") == "gzip"; zipped != (len(body) >= minGzipBytes) {
			t.Fatalf("%d bytes: compressed = %v", len(body), zipped)
		} else if zipped {
			zr, err := gzip.NewReader(rec.Body)
			if err != nil {
				t.Fatal(err)
			}
			got = zr
		}
		if read, err := io.ReadAll(got); err != nil || !bytes.Equal(read, body) || rec.Code != http.StatusCreated {
			t.Fatalf("status %d, err %v, %d bytes", rec.Code, err, len(read))
		}
	}
}
