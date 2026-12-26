package app

import (
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"
)

var (
	gherkinBlock = regexp.MustCompile("(?s)```gherkin\n(.*?)```")
	gherkinStep  = regexp.MustCompile(`^(?:Given|When|Then|And) (.+)$`)
)

// steps maps a sentence to its action. "{}" matches one quoted name or one number.
type steps map[string]func(args []string)

// runFeature executes the scenarios written in a spec, so the spec and the behavior cannot drift.
func runFeature(t *testing.T, spec string, define func(t *testing.T) steps) {
	t.Helper()
	runFeatures(t, define, spec)
}

// runFeatures runs several specs that share their sentences; every sentence must be used somewhere.
func runFeatures(t *testing.T, define func(t *testing.T) steps, specs ...string) {
	t.Helper()
	unused := map[string]bool{}
	for sentence := range define(t) {
		unused[sentence] = true
	}
	for _, spec := range specs {
		for _, scenario := range scenariosOf(t, spec) {
			name, body, _ := strings.Cut(scenario, "\n")
			t.Run(name, func(t *testing.T) { runScenario(t, define(t), body, unused) })
		}
	}
	for sentence := range unused {
		t.Errorf("unused step definition: %s", sentence)
	}
}

func scenariosOf(t *testing.T, spec string) []string {
	t.Helper()
	doc, err := os.ReadFile("../../specs/behavior/" + spec)
	if err != nil {
		t.Fatal(err)
	}
	block := gherkinBlock.FindSubmatch(doc)
	if block == nil {
		t.Fatalf("%s has no gherkin block", spec)
	}
	scenarios := strings.Split(string(block[1]), "Scenario: ")[1:]
	if len(scenarios) == 0 {
		t.Fatalf("%s has no scenario", spec)
	}
	return scenarios
}

func runScenario(t *testing.T, defined steps, body string, unused map[string]bool) {
	t.Helper()
	for line := range strings.Lines(body) {
		step := gherkinStep.FindStringSubmatch(strings.TrimSpace(line))
		if step == nil {
			continue
		}
		var found []string
		var args []string
		for sentence := range defined {
			if m := sentencePattern(sentence).FindStringSubmatch(step[1]); m != nil {
				found, args = append(found, sentence), captured(m[1:])
			}
		}
		if len(found) != 1 { // two would run one of them at random
			t.Fatalf("step %q has %d definitions: %q", step[1], len(found), found)
		}
		delete(unused, found[0])
		defined[found[0]](args)
	}
}

// captured joins the quoted and the bare group of each "{}"; only one of them matched.
func captured(groups []string) []string {
	args := make([]string, 0, len(groups)/2)
	for pair := range slices.Chunk(groups, 2) {
		args = append(args, pair[0]+pair[1])
	}
	return args
}

// particles change with the word before them, so "{}이" also matches "{}가".
var particles = strings.NewReplacer(
	`\{\}이다`, `{}이다`, `\{\}이 `, `{}(?:이|가) `, `\{\}가 `, `{}(?:이|가) `, `\{\}를 `, `{}(?:을|를) `, `\{\}와 `, `{}(?:과|와) `, `\{\}는 `, `{}(?:은|는) `, `\{\}`, `{}`,
)

func sentencePattern(sentence string) *regexp.Regexp {
	pattern := particles.Replace(regexp.QuoteMeta(sentence))
	return regexp.MustCompile("^" + strings.ReplaceAll(pattern, "{}", `(?:"([^"]+)"|(\S+?))`) + "$")
}
