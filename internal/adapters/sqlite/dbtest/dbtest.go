// Package dbtest gives each test its own empty database without migrating it from nothing every time.
package dbtest

import (
	"io"
	"os"
	"path/filepath"
	"sync"
	"testing"
)

var (
	once     sync.Once
	migrated []byte
	failed   error
)

// Path returns a new file holding an already migrated, empty database. Migrating once and copying is
// twenty times faster under the race detector; the migration tests still start from nothing.
func Path[S io.Closer](t testing.TB, open func(dsn string) (S, error)) string {
	t.Helper()
	once.Do(func() {
		dir, err := os.MkdirTemp("", "forum-db-")
		if err != nil {
			failed = err
			return
		}
		defer func() { _ = os.RemoveAll(dir) }()
		file := filepath.Join(dir, "empty.db")
		store, err := open(file)
		if err == nil {
			err = store.Close() // folds the write-ahead log into the file
		}
		if err == nil {
			migrated, err = os.ReadFile(file) //nolint:gosec // made just above
		}
		failed = err
	})
	if failed != nil {
		t.Fatal(failed)
	}
	file := filepath.Join(t.TempDir(), "forum.db")
	if err := os.WriteFile(file, migrated, 0o600); err != nil {
		t.Fatal(err)
	}
	return file
}

// Open returns a new, empty store that closes with the test.
func Open[S io.Closer](t testing.TB, open func(dsn string) (S, error)) S {
	t.Helper()
	store, err := open(Path(t, open))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = store.Close() })
	return store
}
