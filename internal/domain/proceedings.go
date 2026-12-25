package domain

import (
	"errors"
	"strings"
	"time"
)

// ForumProceedings is the structured knowledge artifact generated at the end of a session (FORUM-003).
type ForumProceedings struct {
	ID               string          `json:"id,omitempty"`
	SessionID        string          `json:"session_id"`
	SchemaVersion    string          `json:"schema_version,omitempty"`
	Topic            string          `json:"topic"`
	Frame            DiscussionFrame `json:"frame"`
	KeyEvidence      []Evidence      `json:"key_evidence"`
	Issues           []Issue         `json:"issues,omitempty"`
	Agreements       []string        `json:"agreements"`
	OpenTradeoffs    []string        `json:"open_tradeoffs"`
	TopQA            []QaBoardItem   `json:"top_qa,omitempty"`
	Decision         *Decision       `json:"decision,omitempty"`
	SpinOffSeedTopic []string        `json:"spinoff_seed_topics"`
	CreatedAt        time.Time       `json:"created_at,omitempty"`
}

// Validate checks DATA-001 invariants for ForumProceedings.
func (fp ForumProceedings) Validate() error {
	if strings.TrimSpace(fp.ID) == "" || strings.TrimSpace(fp.SessionID) == "" {
		return errors.New("proceedings requires id and session_id")
	}
	if fp.SchemaVersion != SchemaVersion {
		return errors.New("proceedings schema_version must be " + SchemaVersion)
	}
	if strings.TrimSpace(fp.Topic) == "" {
		return errors.New("proceedings requires topic")
	}
	if err := fp.Frame.Validate(); err != nil {
		return err
	}
	if fp.CreatedAt.IsZero() {
		return errors.New("proceedings requires non-zero created_at")
	}
	return nil
}

// ToMarkdown exports the result a reader keeps: the recommendation first, then what led to it (FORUM-003).
// Sections without content are left out.
func (fp ForumProceedings) ToMarkdown() string {
	var b strings.Builder
	b.WriteString("# " + fp.Topic + "\n\n")
	if fp.Decision != nil {
		b.WriteString(fp.Decision.ToMarkdown()[len("# "+fp.Decision.Topic)+2:] + "\n")
	}
	bullets(&b, "함께 따져 본 질문", fp.Frame.CoreQuestions, plain)
	bullets(&b, "서로 부딪힌 가치", fp.Frame.TensionAxes, plain)
	bullets(&b, "근거", fp.KeyEvidence, func(ev Evidence) string {
		if ev.SourceRef == "" {
			return ev.Summary
		}
		return ev.Summary + " (" + ev.SourceRef + ")"
	})
	bullets(&b, "주요 쟁점", fp.Issues, func(iss Issue) string {
		return strings.TrimSuffix("**"+iss.Title+"**: "+iss.Description, ": ")
	})
	bullets(&b, "합의한 점", fp.Agreements, plain)
	bullets(&b, "더 이야기할 점", fp.OpenTradeoffs, plain)
	bullets(&b, "질문과 답", fp.TopQA, func(qa QaBoardItem) string {
		if qa.Answer == nil {
			return "**" + qa.Prompt + "**"
		}
		return "**" + qa.Prompt + "** " + qa.Answer.ElevatedSynthesis
	})
	bullets(&b, "이어서 이야기할 주제", fp.SpinOffSeedTopic, plain)
	return strings.TrimRight(b.String(), "\n") + "\n"
}

func plain(s string) string { return s }

func bullets[T any](b *strings.Builder, title string, items []T, line func(T) string) {
	if len(items) == 0 {
		return
	}
	b.WriteString("## " + title + "\n\n")
	for _, item := range items {
		b.WriteString("- " + line(item) + "\n")
	}
	b.WriteString("\n")
}
