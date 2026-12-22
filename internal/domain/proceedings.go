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

// ToMarkdown exports ForumProceedings as structured Korean Markdown (FORUM-003).
func (fp ForumProceedings) ToMarkdown() string {
	var b strings.Builder
	b.WriteString("# AI-Forum 회의록: " + fp.Topic + "\n\n")
	if fp.Decision != nil {
		b.WriteString(strings.ReplaceAll(fp.Decision.ToMarkdown(), "\n## ", "\n### ")[len("# "+fp.Decision.Topic)+2:] + "\n")
	}
	b.WriteString("## 1. 개회 프레임 (DiscussionFrame)\n")
	if fp.Frame.FramedBy != "" {
		b.WriteString("- 작성 주체: `" + string(fp.Frame.FramedBy) + "`\n")
	}
	for _, q := range fp.Frame.CoreQuestions {
		b.WriteString("- 핵심 질문: " + q + "\n")
	}
	for _, axis := range fp.Frame.TensionAxes {
		b.WriteString("- 긴장 축: " + axis + "\n")
	}
	b.WriteString("\n## 2. 핵심 근거 데이터\n")
	if len(fp.KeyEvidence) == 0 {
		b.WriteString("- (기록된 근거 없음)\n")
	}
	for _, ev := range fp.KeyEvidence {
		b.WriteString("- **" + ev.ID + "**: " + ev.Summary)
		if ev.SourceRef != "" {
			b.WriteString(" (" + ev.SourceRef + ")")
		}
		b.WriteString("\n")
	}
	b.WriteString("\n## 3. 도출 쟁점\n")
	if len(fp.Issues) == 0 {
		b.WriteString("- (기록된 쟁점 없음)\n")
	}
	for _, iss := range fp.Issues {
		b.WriteString("- **" + iss.Title + "** (`" + iss.ID + "`): " + iss.Description + "\n")
	}
	b.WriteString("\n## 4. 합의점\n")
	if len(fp.Agreements) == 0 {
		b.WriteString("- (기록된 합의 없음)\n")
	}
	for _, ag := range fp.Agreements {
		b.WriteString("- " + ag + "\n")
	}
	b.WriteString("\n## 5. 미해결 트레이드오프\n")
	if len(fp.OpenTradeoffs) == 0 {
		b.WriteString("- (기록된 트레이드오프 없음)\n")
	}
	for _, tr := range fp.OpenTradeoffs {
		b.WriteString("- " + tr + "\n")
	}
	b.WriteString("\n## 6. 상위 Q&A 및 고차원 답변\n")
	if len(fp.TopQA) == 0 {
		b.WriteString("- (기록된 Q&A 없음)\n")
	}
	for _, qa := range fp.TopQA {
		b.WriteString("### Q. " + qa.Prompt + "\n")
		if qa.Answer != nil {
			if qa.Answer.ConventionAudit != "" {
				b.WriteString("- **통념/휴리스틱 검증**: " + qa.Answer.ConventionAudit + "\n")
			}
			if qa.Answer.TradeoffAnalysis != "" {
				b.WriteString("- **트레이드오프 분석**: " + qa.Answer.TradeoffAnalysis + "\n")
			}
			b.WriteString("- **고차원 종합 해법**: " + qa.Answer.ElevatedSynthesis + "\n")
		}
		b.WriteString("\n")
	}
	b.WriteString("## 7. 후속 포럼(Spin-off) 씨앗 주제\n")
	if len(fp.SpinOffSeedTopic) == 0 {
		b.WriteString("- (제안된 후속 주제 없음)\n")
	}
	for _, seed := range fp.SpinOffSeedTopic {
		b.WriteString("- " + seed + "\n")
	}
	return b.String()
}
