package sqlite

import (
	"fmt"
	"strings"
	"testing"

	"ai-forum/internal/domain"
)

// keptAfterDelete still names a deleted forum on purpose: what was spent stays spent.
var keptAfterDelete = map[string]bool{"credit_ledger": true}

// FORUM-010, DATA-004 invariant: deleting leaves no row behind in any table that names the thing,
// including tables added after this test was written, and touches nothing else.
func TestForum010DeletingLeavesNothingBehind(t *testing.T) {
	for column, del := range map[string]func(*Store, string) error{
		"session_id": func(s *Store, id string) error { return s.DeleteSession(t.Context(), id) },
		"room_id":    func(s *Store, id string) error { return s.DeleteRoom(t.Context(), id) },
	} {
		t.Run(column, func(t *testing.T) {
			s := newAccountStore(t)
			parent := map[string]string{"session_id": "sessions", "room_id": "rooms"}[column]
			tables := tablesWith(t, s, column)
			if len(tables) == 0 {
				t.Fatal("no table names it")
			}
			exec(t, s, "PRAGMA foreign_keys = OFF")
			for _, id := range []string{"gone", "stays"} {
				fillRow(t, s, parent, "id", id)
				for _, table := range tables {
					fillRow(t, s, table, column, id)
				}
			}
			exec(t, s, "PRAGMA foreign_keys = ON")
			if err := del(s, "gone"); err != nil {
				t.Fatal(err)
			}
			if err := del(s, "gone"); err != domain.ErrNotFound { //nolint:errorlint // the port promises this very value.
				t.Fatalf("second delete: want ErrNotFound, got %v", err)
			}
			for _, table := range tables {
				if got := count(t, s, table, column, "gone"); (got > 0) != keptAfterDelete[table] {
					t.Errorf("%s keeps %d rows of a deleted one", table, got)
				}
				if count(t, s, table, column, "stays") != 1 {
					t.Errorf("%s lost a row of another one", table)
				}
			}
		})
	}
}

// FORUM-011 invariant: a deleted account is named nowhere, others keep theirs, and the credits it
// spent still count.
func TestForum011DeletingAnAccountLeavesNothingBehind(t *testing.T) {
	s := newAccountStore(t)
	named := map[string]string{}
	for _, column := range []string{"account_id", "owner_id"} {
		for _, table := range tablesWith(t, s, column) {
			named[table] = column
		}
	}
	exec(t, s, "PRAGMA foreign_keys = OFF")
	for _, id := range []string{"gone", "stays"} {
		fillRow(t, s, "accounts", "id", id)
		for table, column := range named {
			fillRow(t, s, table, column, id)
		}
	}
	exec(t, s, "PRAGMA foreign_keys = ON")
	if err := s.DeleteAccount(t.Context(), "gone"); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteAccount(t.Context(), "gone"); err != domain.ErrNotFound { //nolint:errorlint // the port promises this very value.
		t.Fatalf("second delete: want ErrNotFound, got %v", err)
	}
	named["accounts"] = "id"
	for table, column := range named {
		if got := count(t, s, table, column, "gone"); got != 0 {
			t.Errorf("%s keeps %d rows of the deleted account", table, got)
		}
		if count(t, s, table, column, "stays") != 1 {
			t.Errorf("%s lost a row of another account", table)
		}
	}
	if count(t, s, "credit_ledger", "account_id", spentByDeleted) != 1 {
		t.Error("spent credits must still count against the free pool")
	}
}

func exec(t *testing.T, s *Store, query string, args ...any) {
	t.Helper()
	if _, err := s.db.ExecContext(t.Context(), query, args...); err != nil {
		t.Fatalf("%s: %v", query, err)
	}
}

func count(t *testing.T, s *Store, table, column, id string) (n int) {
	t.Helper()
	query := fmt.Sprintf("SELECT COUNT(*) FROM %s WHERE %s = ?", table, column) //nolint:gosec // names come from the schema.
	if err := s.db.QueryRowContext(t.Context(), query, id).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func strs(t *testing.T, s *Store, query string, args ...any) (out []string) {
	t.Helper()
	rows, err := s.db.QueryContext(t.Context(), query, args...)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var v string
		if err := rows.Scan(&v); err != nil {
			t.Fatal(err)
		}
		out = append(out, v)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

func tablesWith(t *testing.T, s *Store, column string) []string {
	t.Helper()
	return strs(t, s, `SELECT m.name FROM sqlite_master m JOIN pragma_table_info(m.name) c WHERE m.type = 'table' AND c.name = ?`, column)
}

// fillRow inserts one row that names id, whatever else the table asks for.
func fillRow(t *testing.T, s *Store, table, column, id string) {
	t.Helper()
	columns := strs(t, s, `SELECT name FROM pragma_table_info(?)`, table)
	values := make([]any, len(columns))
	for i := range values {
		values[i] = "1-" + id
		if columns[i] == column {
			values[i] = id
		}
	}
	marks := strings.TrimSuffix(strings.Repeat("?,", len(columns)), ",")
	exec(t, s, fmt.Sprintf("INSERT INTO %s (%s) VALUES (%s)", table, strings.Join(columns, ","), marks), values...) //nolint:gosec // names come from the schema.
}
