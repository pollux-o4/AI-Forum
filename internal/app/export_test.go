package app

import "testing"

// Steps and RunFeature let tests that need a real adapter run a spec's scenarios.
type Steps = map[string]func(args []string)

func RunFeature(t *testing.T, spec string, define func(t *testing.T) Steps) {
	t.Helper()
	runFeature(t, spec, func(t *testing.T) steps { return define(t) })
}
