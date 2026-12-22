package internal_test

import (
	"bytes"
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

const modulePrefix = "ai-forum/"

// validateImport enforces ADR-0008 Hexagonal Architecture dependency rules for Go packages.
func validateImport(srcPkg, importPath string) string {
	isInternal := strings.HasPrefix(importPath, modulePrefix)
	isThirdParty := !isInternal && strings.Contains(strings.Split(importPath, "/")[0], ".")

	switch {
	case srcPkg == "internal/domain" || strings.HasPrefix(srcPkg, "internal/domain/"):
		if isThirdParty {
			return "internal/domain must depend on Go stdlib only (no third-party packages)"
		}
		if isInternal && !strings.HasPrefix(importPath, modulePrefix+"internal/domain") {
			return "internal/domain must not import other internal packages"
		}

	case srcPkg == "internal/app" || strings.HasPrefix(srcPkg, "internal/app/"):
		if isInternal &&
			!strings.HasPrefix(importPath, modulePrefix+"internal/domain") &&
			!strings.HasPrefix(importPath, modulePrefix+"internal/app") {
			return "internal/app must depend only on internal/domain (no adapters or webui)"
		}

	case strings.HasPrefix(srcPkg, "internal/adapters/"):
		srcAdapter := adapterKey(srcPkg)
		if strings.HasPrefix(importPath, modulePrefix+"internal/webui") {
			return "internal/adapters must not import internal/webui directly (wire via cmd/aiforum)"
		}
		if strings.HasPrefix(importPath, modulePrefix+"internal/adapters/") {
			targetAdapter := adapterKey(strings.TrimPrefix(importPath, modulePrefix))
			if targetAdapter != srcAdapter {
				return "adapters must remain isolated and not import sibling adapters (" + srcAdapter + " -> " + targetAdapter + ")"
			}
		}

	case srcPkg == "internal/webui" || strings.HasPrefix(srcPkg, "internal/webui/"):
		if isInternal && !strings.HasPrefix(importPath, modulePrefix+"internal/webui") {
			return "internal/webui is a leaf bundle and must not import other internal packages"
		}
	}

	return ""
}

func adapterKey(pkgPath string) string {
	rest := strings.TrimPrefix(pkgPath, "internal/adapters/")
	parts := strings.Split(rest, "/")
	if len(parts) == 0 {
		return ""
	}
	return parts[0]
}

// TestHexagonalArchitectureBoundaries inspects all Go source files in internal/ and enforces ADR-0008.
func TestHexagonalArchitectureBoundaries(t *testing.T) {
	fset := token.NewFileSet()
	err := filepath.WalkDir(".", func(path string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if d.IsDir() {
			if d.Name() == "dist" || d.Name() == "testdata" {
				return filepath.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}

		file, parseErr := parser.ParseFile(fset, path, nil, parser.ImportsOnly)
		if parseErr != nil {
			t.Fatalf("parse %s: %v", path, parseErr)
		}

		dir := filepath.ToSlash(filepath.Dir(path))
		srcPkg := "internal"
		if dir != "." {
			srcPkg = "internal/" + dir
		}

		for _, imp := range file.Imports {
			importPath, unquoteErr := strconv.Unquote(imp.Path.Value)
			if unquoteErr != nil {
				t.Fatalf("unquote import in %s: %v", path, unquoteErr)
			}
			if violation := validateImport(srcPkg, importPath); violation != "" {
				t.Errorf("%s (%s) imports %q: %s", path, srcPkg, importPath, violation)
			}
		}
		return nil
	})
	if err != nil {
		t.Fatalf("walk internal/: %v", err)
	}
}

// TestHexagonalRuleSelfCheck verifies that forbidden imports are actively caught by validateImport.
func TestHexagonalRuleSelfCheck(t *testing.T) {
	cases := []struct {
		src     string
		imp     string
		wantErr bool
	}{
		{"internal/domain", "ai-forum/internal/adapters/sqlite", true},
		{"internal/domain", "modernc.org/sqlite", true},
		{"internal/domain", "time", false},
		{"internal/app", "ai-forum/internal/domain", false},
		{"internal/app", "ai-forum/internal/adapters/http", true},
		{"internal/app", "ai-forum/internal/webui", true},
		{"internal/adapters/http", "ai-forum/internal/app", false},
		{"internal/adapters/http", "ai-forum/internal/adapters/sqlite", true},
		{"internal/adapters/http", "ai-forum/internal/webui", true},
		{"internal/webui", "ai-forum/internal/domain", true},
	}

	for _, tc := range cases {
		got := validateImport(tc.src, tc.imp)
		if tc.wantErr && got == "" {
			t.Errorf("expected violation for %s -> %s, got none", tc.src, tc.imp)
		}
		if !tc.wantErr && got != "" {
			t.Errorf("expected %s -> %s to be allowed, got: %s", tc.src, tc.imp, got)
		}
	}
}

const maxProductionGoLines = 400

// TestProductionGoFileMaxLines enforces that non-test Go source files stay at or below 400 lines.
func TestProductionGoFileMaxLines(t *testing.T) {
	err := filepath.WalkDir(".", func(path string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if d.IsDir() {
			if d.Name() == "dist" || d.Name() == "testdata" {
				return filepath.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		data, readErr := os.ReadFile(path)
		if readErr != nil {
			t.Fatalf("read %s: %v", path, readErr)
		}
		lines := bytes.Count(data, []byte("\n"))
		if lines > maxProductionGoLines {
			t.Errorf("%s has %d lines (max %d)", path, lines, maxProductionGoLines)
		}
		return nil
	})
	if err != nil {
		t.Fatalf("walk internal/: %v", err)
	}
}
