package localai

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"ai-forum/internal/domain"
)

type driver interface {
	id() string
	name() string
	bin() string
	login() string
	prepare(dir string, prompt domain.Prompt) (args []string, outFile string, err error)
	parse(stdout []byte, outFile string) (domain.Completion, error)
}

var errNoAnswer = errors.New("no answer in the output")

type claudeDriver struct{}

func (claudeDriver) id() string    { return "pc-claude" }
func (claudeDriver) name() string  { return "클로드" }
func (claudeDriver) bin() string   { return "claude" }
func (claudeDriver) login() string { return "claude auth login" }

func (claudeDriver) prepare(_ string, prompt domain.Prompt) ([]string, string, error) {
	tools := "WebSearch,WebFetch"
	if prompt.Offline {
		tools = ""
	}
	args := []string{
		"-p",
		"--output-format", "json",
		"--json-schema", string(prompt.Schema),
		"--permission-mode", "dontAsk",
		"--tools", tools,
		"--allowedTools", tools,
		"--strict-mcp-config",
		"--setting-sources", "",
		"--no-session-persistence",
	}
	return args, "", nil
}

type claudeEnvelope struct {
	IsError          bool            `json:"is_error"`
	Result           string          `json:"result"`
	StructuredOutput json.RawMessage `json:"structured_output"`
	Usage            struct {
		InputTokens  int `json:"input_tokens"`
		OutputTokens int `json:"output_tokens"`
	} `json:"usage"`
}

func (claudeDriver) parse(stdout []byte, _ string) (domain.Completion, error) {
	stdout = bytes.TrimSpace(stdout)
	if bytes.HasPrefix(stdout, []byte("[")) { // with a verbose setting every event is listed, the result last
		var events []json.RawMessage
		if err := json.Unmarshal(stdout, &events); err != nil || len(events) == 0 {
			return domain.Completion{}, fmt.Errorf("read events: %w", errors.Join(err, errNoAnswer))
		}
		stdout = events[len(events)-1]
	}
	var env claudeEnvelope
	if err := json.Unmarshal(stdout, &env); err != nil {
		return domain.Completion{}, fmt.Errorf("read result: %w", err)
	}
	if env.IsError {
		return domain.Completion{}, errors.New(env.Result)
	}
	if len(env.StructuredOutput) == 0 {
		return domain.Completion{}, errNoAnswer
	}
	return domain.Completion{JSON: env.StructuredOutput, Tokens: env.Usage.InputTokens + env.Usage.OutputTokens}, nil
}

type codexDriver struct{}

// codexOff are the tools an answer never needs. A read-only sandbox still lets Codex read every file
// of this PC, so the tools themselves are taken away; the web search stays.
var codexOff = []string{
	"shell_tool", "unified_exec", "apps", "plugins", "browser_use", "browser_use_external", "browser_use_full_cdp_access",
	"in_app_browser", "computer_use", "multi_agent", "view_image", "image_generation",
}

func (codexDriver) id() string    { return "pc-codex" }
func (codexDriver) name() string  { return "코덱스" }
func (codexDriver) bin() string   { return "codex" }
func (codexDriver) login() string { return "codex login" }

func (codexDriver) prepare(dir string, prompt domain.Prompt) ([]string, string, error) {
	schemaFile := filepath.Join(dir, "schema.json")
	if err := os.WriteFile(schemaFile, prompt.Schema, 0o600); err != nil {
		return nil, "", fmt.Errorf("write schema: %w", err)
	}
	outFile := filepath.Join(dir, "output.json")
	args := []string{"exec", "--ephemeral", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check", "-s", "read-only"}
	for _, tool := range codexOff {
		args = append(args, "--disable", tool)
	}
	if prompt.Offline {
		args = append(args, "-c", `web_search="disabled"`)
	}
	return append(args, "--json", "--output-schema", schemaFile, "-o", outFile, "-"), outFile, nil
}

// codexEvent is the part of an event line that matters here.
type codexEvent struct {
	Type    string `json:"type"`
	Message string `json:"message"`
	Error   struct {
		Message string `json:"message"`
	} `json:"error"`
	Usage struct {
		InputTokens  int `json:"input_tokens"`
		OutputTokens int `json:"output_tokens"`
	} `json:"usage"`
}

func (codexDriver) parse(stdout []byte, outFile string) (domain.Completion, error) {
	var tokens int
	var trouble string
	for line := range bytes.Lines(stdout) {
		var event codexEvent
		if json.Unmarshal(line, &event) != nil {
			continue
		}
		tokens += event.Usage.InputTokens + event.Usage.OutputTokens
		if event.Type == "error" || event.Type == "turn.failed" {
			trouble = event.Message + event.Error.Message
		}
	}
	answer, err := os.ReadFile(outFile) //nolint:gosec // the path is made by prepare
	if err != nil || !json.Valid(answer) {
		return domain.Completion{}, errors.Join(errNoAnswer, errors.New(trouble))
	}
	return domain.Completion{JSON: answer, Tokens: tokens}, nil
}
