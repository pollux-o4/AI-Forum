package app

import (
	"bytes"
	"encoding/json"
	"fmt"

	"ai-forum/internal/domain"
)

type sessionFields map[string]json.RawMessage

// fieldsOf is taken before a change, because changes may edit the session's lists in place.
func fieldsOf(session domain.ForumSession) (sessionFields, error) {
	raw, err := json.Marshal(session)
	if err != nil {
		return nil, fmt.Errorf("encode session: %w", err)
	}
	var fields sessionFields
	if err := json.Unmarshal(raw, &fields); err != nil {
		return nil, fmt.Errorf("split session: %w", err)
	}
	return fields, nil
}

// changedSince keeps only what moved. Screens lay it over the session they already hold, so the cast
// and the programme are not sent again with every step (DATA-001).
func (f sessionFields) changedSince(before sessionFields) sessionFields {
	changed := sessionFields{"id": f["id"]}
	for name, value := range f {
		if !bytes.Equal(value, before[name]) {
			changed[name] = value
		}
	}
	return changed
}
