package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"ai-forum/internal/domain"
)

type preparedQaItem struct {
	item          domain.QaBoardItem
	mergedJSON    string
	ansJSON       string
	status        domain.QaItemStatus
	schemaVersion string
}

func prepareQaRecord(item domain.QaBoardItem) (preparedQaItem, error) {
	if err := item.Validate(); err != nil {
		return preparedQaItem{}, fmt.Errorf("invalid qa item: %w", err)
	}
	mergedJSON, err := marshalJSON(item.MergedFrom, "[]")
	if err != nil {
		return preparedQaItem{}, err
	}
	ansJSON := ""
	if item.Answer != nil {
		ansJSON, err = marshalJSON(item.Answer, "")
		if err != nil {
			return preparedQaItem{}, err
		}
	}
	status := item.Status
	if status == "" {
		status = domain.QaStatusOpen
	}
	schemaVersion := item.SchemaVersion
	if schemaVersion == "" {
		schemaVersion = domain.SchemaVersion
	}
	return preparedQaItem{
		item:          item,
		mergedJSON:    mergedJSON,
		ansJSON:       ansJSON,
		status:        status,
		schemaVersion: schemaVersion,
	}, nil
}

// SaveQaItems validates and upserts one or more QaBoardItems and their contributions in a single transaction.
func (s *Store) SaveQaItems(ctx context.Context, items ...domain.QaBoardItem) error {
	if len(items) == 0 {
		return nil
	}
	prepared := make([]preparedQaItem, len(items))
	for i, item := range items {
		p, err := prepareQaRecord(item)
		if err != nil {
			return err
		}
		prepared[i] = p
	}

	return inTx(ctx, s.db, func(tx *sql.Tx) error {
		for _, p := range prepared {
			item := p.item
			res, err := tx.ExecContext(ctx, `
INSERT INTO qa_items (
	id, session_id, schema_version, issue_id, kind, prompt,
	upvotes, priority_score, merged_from_json, status, answer_json, created_at, updated_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	schema_version = excluded.schema_version,
	issue_id = excluded.issue_id,
	kind = excluded.kind,
	prompt = excluded.prompt,
	upvotes = excluded.upvotes,
	priority_score = excluded.priority_score,
	merged_from_json = excluded.merged_from_json,
	status = excluded.status,
	answer_json = excluded.answer_json,
	updated_at = excluded.updated_at
WHERE session_id = excluded.session_id
`,
				item.ID, item.SessionID, p.schemaVersion, item.IssueID, string(item.Kind),
				item.Prompt, item.Upvotes, item.PriorityScore, p.mergedJSON, string(p.status),
				p.ansJSON, item.CreatedAt, item.UpdatedAt,
			)
			if err := savedInForum(res, err); err != nil {
				return fmt.Errorf("upsert qa item %s: %w", item.ID, err)
			}

			for _, c := range item.Contributions {
				res, err := tx.ExecContext(ctx, `
INSERT INTO qa_comments (id, session_id, qa_item_id, author_id, kind, body, created_at)
VALUES (?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
	qa_item_id = excluded.qa_item_id,
	author_id = excluded.author_id,
	kind = excluded.kind,
	body = excluded.body,
	created_at = excluded.created_at
WHERE session_id = excluded.session_id
`,
					c.ID, item.SessionID, item.ID, c.AuthorID, string(c.Kind), c.Body, c.CreatedAt,
				)
				if err := savedInForum(res, err); err != nil {
					return fmt.Errorf("upsert qa comment %s: %w", c.ID, err)
				}
			}
		}
		return nil
	})
}

// AddQaContribution validates and inserts an audience contribution onto an existing QA item.
func (s *Store) AddQaContribution(ctx context.Context, sessionID, qaItemID string, contrib domain.AudienceContribution) error {
	if strings.TrimSpace(contrib.ID) == "" || strings.TrimSpace(contrib.Body) == "" {
		return errors.New("audience contribution requires id and body")
	}
	switch contrib.Kind {
	case domain.ContributionExperience,
		domain.ContributionAlternative,
		domain.ContributionSocialConvention,
		domain.ContributionBelief,
		domain.ContributionHeuristic:
	default:
		return errors.New("unsupported audience contribution kind: " + string(contrib.Kind))
	}

	var existingSession string
	err := s.db.QueryRowContext(ctx, `SELECT session_id FROM qa_items WHERE id = ?`, qaItemID).Scan(&existingSession)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && existingSession != sessionID) {
		return domain.ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("verify qa item: %w", err)
	}

	_, err = s.db.ExecContext(ctx, `
INSERT INTO qa_comments (id, session_id, qa_item_id, author_id, kind, body, created_at)
VALUES (?, ?, ?, ?, ?, ?, ?)
`,
		contrib.ID, sessionID, qaItemID, contrib.AuthorID, string(contrib.Kind), contrib.Body, contrib.CreatedAt,
	)
	if err != nil {
		return fmt.Errorf("insert qa comment: %w", err)
	}
	return nil
}

// RecordQaUpvote atomically validates and applies an upvote delta to a QA item.
func (s *Store) RecordQaUpvote(ctx context.Context, rec domain.QaUpvoteRecord) (int, error) {
	if strings.TrimSpace(rec.ID) == "" || strings.TrimSpace(rec.SessionID) == "" || strings.TrimSpace(rec.QaItemID) == "" {
		return 0, errors.New("upvote record requires id, session_id, and qa_item_id")
	}
	if rec.CreatedAt.IsZero() {
		return 0, errors.New("upvote record requires non-zero created_at")
	}

	var next int
	err := inTx(ctx, s.db, func(tx *sql.Tx) error {
		var (
			existingSession string
			currentUpvotes  int
		)
		err := tx.QueryRowContext(ctx, `SELECT session_id, upvotes FROM qa_items WHERE id = ?`, rec.QaItemID).Scan(&existingSession, &currentUpvotes)
		if errors.Is(err, sql.ErrNoRows) || (err == nil && existingSession != rec.SessionID) {
			return domain.ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("query qa item upvotes: %w", err)
		}

		next = currentUpvotes + rec.Delta
		if next < 0 {
			return errors.New("upvote count cannot be negative")
		}
		if _, err := tx.ExecContext(ctx, `UPDATE qa_items SET upvotes = ?, updated_at = ? WHERE id = ?`, next, formatTime(rec.CreatedAt), rec.QaItemID); err != nil {
			return fmt.Errorf("update qa item upvotes: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `
INSERT INTO qa_upvotes (id, session_id, qa_item_id, voter_id, delta, created_at)
VALUES (?, ?, ?, ?, ?, ?)
`, rec.ID, rec.SessionID, rec.QaItemID, rec.VoterID, rec.Delta, formatTime(rec.CreatedAt)); err != nil {
			return fmt.Errorf("insert qa upvote: %w", err)
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	return next, nil
}

type rowScanner interface {
	Scan(dest ...any) error
}

func scanQaItem(sc rowScanner) (domain.QaBoardItem, error) {
	var (
		item       domain.QaBoardItem
		kind       string
		mergedJSON string
		status     string
		ansJSON    string
	)
	if err := sc.Scan(
		&item.ID, &item.SessionID, &item.SchemaVersion, &item.IssueID,
		&kind, &item.Prompt, &item.Upvotes, &item.PriorityScore,
		&mergedJSON, &status, &ansJSON, &item.CreatedAt, &item.UpdatedAt,
	); err != nil {
		return domain.QaBoardItem{}, err
	}
	item.Kind = domain.QuestionKind(kind)
	item.Status = domain.QaItemStatus(status)
	if err := unmarshalJSON(mergedJSON, &item.MergedFrom); err != nil {
		return domain.QaBoardItem{}, err
	}
	if ansJSON != "" {
		var ans domain.HigherOrderAnswer
		if err := unmarshalJSON(ansJSON, &ans); err != nil {
			return domain.QaBoardItem{}, err
		}
		item.Answer = &ans
	}
	return item, nil
}

// GetQaItem loads a single QaBoardItem and its contributions, returning domain.ErrNotFound if absent.
func (s *Store) GetQaItem(ctx context.Context, sessionID, qaItemID string) (domain.QaBoardItem, error) {
	row := s.db.QueryRowContext(ctx, `
SELECT id, session_id, schema_version, issue_id, kind, prompt,
       upvotes, priority_score, merged_from_json, status, answer_json, created_at, updated_at
FROM qa_items
WHERE session_id = ? AND id = ?
`, sessionID, qaItemID)
	item, err := scanQaItem(row)
	if errors.Is(err, sql.ErrNoRows) {
		return domain.QaBoardItem{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.QaBoardItem{}, fmt.Errorf("query qa item: %w", err)
	}

	rows, err := s.db.QueryContext(ctx, `
SELECT id, author_id, kind, body, created_at
FROM qa_comments
WHERE session_id = ? AND qa_item_id = ?
ORDER BY created_at ASC, id ASC
`, sessionID, qaItemID)
	if err != nil {
		return domain.QaBoardItem{}, fmt.Errorf("query qa comments: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var (
			c    domain.AudienceContribution
			kind string
		)
		if err := rows.Scan(&c.ID, &c.AuthorID, &kind, &c.Body, &c.CreatedAt); err != nil {
			return domain.QaBoardItem{}, err
		}
		c.Kind = domain.ContributionKind(kind)
		item.Contributions = append(item.Contributions, c)
	}
	if err := rows.Err(); err != nil {
		return domain.QaBoardItem{}, err
	}
	return item, nil
}

func (s *Store) loadQaItems(ctx context.Context, sessionID string) ([]domain.QaBoardItem, error) {
	items, err := s.loadQaItemRows(ctx, sessionID)
	if err != nil {
		return nil, err
	}
	if len(items) == 0 {
		return domain.PrioritizeQaBoard(items), nil
	}
	idxByID := make(map[string]int, len(items))
	for i := range items {
		idxByID[items[i].ID] = i
	}
	crows, err := s.stmts.loadQaComments.QueryContext(ctx, sessionID)
	if err != nil {
		return nil, fmt.Errorf("query qa comments: %w", err)
	}
	defer crows.Close()
	var (
		qaItemID string
		c        domain.AudienceContribution
		cKind    string
	)
	for crows.Next() {
		if err := crows.Scan(&qaItemID, &c.ID, &c.AuthorID, &cKind, &c.Body, &c.CreatedAt); err != nil {
			return nil, err
		}
		if idx, ok := idxByID[qaItemID]; ok {
			c.Kind = domain.ContributionKind(cKind)
			items[idx].Contributions = append(items[idx].Contributions, c)
		}
	}
	if err := crows.Err(); err != nil {
		return nil, err
	}
	return domain.PrioritizeQaBoard(items), nil
}

func (s *Store) loadQaItemRows(ctx context.Context, sessionID string) ([]domain.QaBoardItem, error) {
	rows, err := s.stmts.loadQaItems.QueryContext(ctx, sessionID)
	if err != nil {
		return nil, fmt.Errorf("query qa items: %w", err)
	}
	defer rows.Close()
	var (
		items                             []domain.QaBoardItem
		item                              domain.QaBoardItem
		kind, mergedJSON, status, ansJSON string
	)
	for rows.Next() {
		item.MergedFrom, item.Answer = nil, nil
		if err := rows.Scan(
			&item.ID, &item.SchemaVersion, &item.IssueID, &kind, &item.Prompt, &item.Upvotes,
			&item.PriorityScore, &mergedJSON, &status, &ansJSON, &item.CreatedAt, &item.UpdatedAt,
		); err != nil {
			return nil, err
		}
		item.SessionID, item.Kind, item.Status = sessionID, domain.QuestionKind(kind), domain.QaItemStatus(status)
		if mergedJSON == "[]" {
			item.MergedFrom = []string{}
		} else if err := unmarshalJSON(mergedJSON, &item.MergedFrom); err != nil {
			return nil, err
		}
		if ansJSON != "" {
			var ans domain.HigherOrderAnswer
			if err := unmarshalJSON(ansJSON, &ans); err != nil {
				return nil, err
			}
			item.Answer = &ans
		}
		items = append(items, item)
	}
	return items, rows.Err()
}
