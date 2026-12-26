package localai

import (
	"bytes"
	"regexp"
	"strings"
)

var allowedEnv = map[string]bool{
	"HOME":                    true,
	"PATH":                    true,
	"USER":                    true,
	"LOGNAME":                 true,
	"LANG":                    true,
	"LC_ALL":                  true,
	"TMPDIR":                  true,
	"XDG_CONFIG_HOME":         true,
	"XDG_DATA_HOME":           true,
	"CODEX_HOME":              true,
	"CLAUDE_CONFIG_DIR":       true,
	"CLAUDE_CODE_OAUTH_TOKEN": true,
	"HTTPS_PROXY":             true,
	"HTTP_PROXY":              true,
	"NO_PROXY":                true,
	"SSL_CERT_FILE":           true,
}

func filterEnv(environ []string) []string {
	var out []string
	for _, kv := range environ {
		k, _, ok := strings.Cut(kv, "=")
		if ok && allowedEnv[k] {
			out = append(out, kv)
		}
	}
	return out
}

// Failure says why a program gave no answer. Reason is for the owner; the cause is for the log.
type Failure struct {
	Reason string
	// Either one means that the next question would fail the same way.
	SignedOut, OverLimit bool
	// Busy goes away by itself: too many requests at once, or a server that is overloaded.
	Busy  bool
	cause error
}

func (f *Failure) Error() string { return f.Reason + ": " + f.cause.Error() }
func (f *Failure) Unwrap() error { return f.cause }

// Explain is what the room and the lobby show.
func (f *Failure) Explain() string { return f.Reason }

// Passing tells the room to ask again in a while.
func (f *Failure) Passing() bool { return f.Busy }

var (
	signedOut = regexp.MustCompile(`(?i)authenticat|\blog ?in\b|unauthorized|\b401\b`)
	overLimit = regexp.MustCompile(`(?i)usage limit|hit your (\w+ )?limit|limit reached`)
	busy      = regexp.MustCompile(`(?i)rate.?limit|too many requests|overloaded|stream disconnected|\b(429|500|502|503|504|529)\b`)
)

func classify(name string, cause error) *Failure {
	switch text := cause.Error(); {
	case overLimit.MatchString(text):
		return &Failure{Reason: name + " 사용 한도에 도달했어요. 한도가 다시 채워지면 이어서 할 수 있어요.", OverLimit: true, cause: cause}
	case busy.MatchString(text):
		return &Failure{Reason: name + "에 요청이 몰려 답을 받지 못했어요. 잠시 뒤 다시 시도해 주세요.", Busy: true, cause: cause}
	case signedOut.MatchString(text):
		return &Failure{Reason: name + " 로그인이 만료됐어요. PC에서 다시 로그인해 주세요.", SignedOut: true, cause: cause}
	default:
		return &Failure{Reason: name + "를 실행하지 못했어요.", cause: cause}
	}
}

// errorLines keeps only what the program itself calls an error. The rest may repeat the question,
// which can speak of logins and limits too.
func errorLines(output string) string {
	var kept []string
	for line := range strings.Lines(output) {
		if strings.HasPrefix(strings.ToLower(line), "error") {
			kept = append(kept, strings.TrimSpace(line))
		}
	}
	return strings.Join(kept, " ")
}

type limitedBuffer struct {
	buf   bytes.Buffer
	limit int
}

func (b *limitedBuffer) Write(p []byte) (int, error) {
	if rem := b.limit - b.buf.Len(); rem > 0 {
		if len(p) > rem {
			b.buf.Write(p[:rem])
		} else {
			b.buf.Write(p)
		}
	}
	return len(p), nil
}

func (b *limitedBuffer) String() string { return b.buf.String() }
