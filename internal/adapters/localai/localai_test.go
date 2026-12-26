//go:build unix

package localai

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"

	"ai-forum/internal/domain"
)

// 검증: FORUM-014. 가짜 프로그램은 진짜와 같은 인자를 받고 같은 모양으로 답한다.

const (
	claudeOK = `cat >/dev/null; printf '{"structured_output":{"ok":true},"usage":{"input_tokens":12,"output_tokens":8}}'`
	saveArg  = `out=""; prev=""; for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done; `
	codexOK  = saveArg + `cat >/dev/null; printf '{"ok":true}' > "$out"; echo '{"type":"turn.completed","usage":{"input_tokens":3,"output_tokens":4}}'`
)

// install makes a PC with the given programs, by name.
func install(t *testing.T, scripts map[string]string, environ ...string) *Pool {
	t.Helper()
	dir := t.TempDir()
	for name, script := range scripts {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("#!/bin/sh\n"+script+"\n"), 0o700); err != nil { //nolint:gosec // it must run
			t.Fatal(err)
		}
	}
	look := func(name string) (string, error) {
		path := filepath.Join(dir, name)
		_, err := os.Stat(path)
		return path, err
	}
	return Find(look, append(environ, "PATH="+os.Getenv("PATH")))
}

func question() domain.Prompt {
	return domain.Prompt{System: "sys", User: "login 429 usage limit", Schema: json.RawMessage(`{"type":"object"}`)}
}

func Test_forum_014_reads_both_programs(t *testing.T) {
	pool := install(t, map[string]string{"claude": claudeOK, "codex": codexOK})
	for id, tokens := range map[string]int{"pc-claude": 20, "pc-codex": 7} {
		done, err := pool.Ask(t.Context(), id, question())
		if err != nil || string(done.JSON) != `{"ok":true}` || done.Tokens != tokens {
			t.Errorf("%s: %s, %d tokens, %v", id, done.JSON, done.Tokens, err)
		}
	}
}

func Test_forum_014_programs_get_no_api_key_and_no_file_tool(t *testing.T) {
	seen := filepath.Join(t.TempDir(), "seen")
	report := `env >> "` + seen + `"; echo "$@" >> "` + seen + `"; `
	pool := install(t, map[string]string{"claude": report + claudeOK, "codex": report + codexOK},
		"HOME=/home/me", "ANTHROPIC_API_KEY=sk-1", "OPENAI_API_KEY=sk-2", "CODEX_API_KEY=sk-3")
	for _, id := range []string{"pc-claude", "pc-codex"} {
		_, _ = pool.Ask(t.Context(), id, question())
	}
	raw, err := os.ReadFile(seen) //nolint:gosec // made above
	if err != nil {
		t.Fatal(err)
	}
	text := string(raw)
	for _, want := range []string{"HOME=/home/me", "--disable shell_tool", "--disable unified_exec", "--tools WebSearch,WebFetch"} {
		if !strings.Contains(text, want) {
			t.Errorf("missing %q", want)
		}
	}
	if strings.Contains(text, "sk-") {
		t.Error("an API key reached a program")
	}
}

func Test_forum_014_says_why_there_is_no_answer(t *testing.T) {
	for name, tc := range map[string]struct {
		id, script, reason string
		ready              bool
	}{
		"claude signed out": {"claude", `printf '{"is_error":true,"result":"Failed to authenticate"}'; exit 1`, "로그인이 만료", false},
		"codex signed out":  {"codex", `echo '{"type":"turn.failed","error":{"message":"unexpected status 401 Unauthorized"}}'; exit 1`, "로그인이 만료", false},
		"codex over limit":  {"codex", `echo '{"type":"error","message":"You have hit your usage limit."}'; exit 1`, "사용 한도", false},
		"codex too busy":    {"codex", `echo '{"type":"error","message":"exceeded retry limit, last status: 429 Too Many Requests"}'; exit 1`, "요청이 몰려", true},
		"broken answer":     {"codex", saveArg + `printf 'not json' > "$out"`, "실행하지 못했어요", true},
		// The question speaks of a login and a limit; repeating it is not a reason.
		"repeats the question": {"claude", `cat >&2; exit 1`, "실행하지 못했어요", true},
	} {
		t.Run(name, func(t *testing.T) {
			pool := install(t, map[string]string{tc.id: tc.script})
			_, err := pool.Ask(t.Context(), "pc-"+tc.id, question())
			var fail *Failure
			if !errors.As(err, &fail) || !strings.Contains(fail.Explain(), tc.reason) {
				t.Fatalf("got %v", err)
			}
			if fail.Passing() != strings.Contains(tc.reason, "몰려") {
				t.Errorf("passing: %v", fail.Passing())
			}
			if app := pool.Apps()[0]; app.Ready != tc.ready || (app.Problem == "") != tc.ready || (app.Login != "") != strings.Contains(tc.reason, "로그인") {
				t.Fatalf("got %+v", app)
			}
		})
	}
}

// Whatever a program does, the lobby stops saying that it is being checked.
func Test_forum_014_a_check_always_ends(t *testing.T) {
	for script, ready := range map[string]bool{"exit 1": false, "echo 'error: 429' >&2; exit 1": true, codexOK: true} {
		pool := install(t, map[string]string{"codex": script})
		pool.Check(t.Context())
		if app := pool.Apps()[0]; app.Checking || app.Ready != ready {
			t.Errorf("%s: %+v", script, app)
		}
	}
}

func Test_forum_014_only_complete_tries_another_program(t *testing.T) {
	pool := install(t, map[string]string{"claude": "exit 1", "codex": codexOK})
	if _, err := pool.Ask(t.Context(), "pc-claude", question()); err == nil {
		t.Error("another program answered in its name")
	}
	if done, err := pool.Complete(t.Context(), question()); err != nil || string(done.JSON) != `{"ok":true}` {
		t.Errorf("got %s, %v", done.JSON, err)
	}
	if none := install(t, nil); len(none.Apps()) != 0 {
		t.Errorf("found %v on an empty PC", none.Apps())
	}
}

func Test_forum_014_cancelling_ends_every_process(t *testing.T) {
	fifo := filepath.Join(t.TempDir(), "started")
	if err := syscall.Mkfifo(fifo, 0o600); err != nil {
		t.Fatal(err)
	}
	pool := install(t, map[string]string{"claude": `sh -c 'echo $$ > "` + fifo + `"; exec tail -f /dev/null' & wait`})
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	ended := make(chan error, 1)
	go func() { _, err := pool.Ask(ctx, "pc-claude", question()); ended <- err }()
	raw, err := os.ReadFile(fifo) //nolint:gosec // made above; blocks until the grandchild runs
	if err != nil {
		t.Fatal(err)
	}
	cancel()
	if err := <-ended; !errors.Is(err, context.Canceled) {
		t.Fatalf("got %v", err)
	}
	pid, err := strconv.Atoi(strings.TrimSpace(string(raw)))
	if err != nil {
		t.Fatal(err)
	}
	// SIGKILL is certain, but the kernel removes the process a moment later.
	for deadline := time.Now().Add(2 * time.Second); !errors.Is(syscall.Kill(pid, 0), syscall.ESRCH); time.Sleep(time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatalf("process %d is still alive", pid)
		}
	}
}
