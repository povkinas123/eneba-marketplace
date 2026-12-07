package architecture

import (
	"fmt"
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func TestFeatureImports(t *testing.T) {
	goMod, err := os.ReadFile("../../go.mod")
	if err != nil {
		t.Fatal(err)
	}
	fields := strings.Fields(string(goMod))
	if len(fields) < 2 || fields[0] != "module" {
		t.Fatal("go.mod is missing its module directive")
	}
	modulePath := fields[1]

	t.Run("source tree", func(t *testing.T) {
		violations, err := featureImportViolations("..", modulePath)
		if err != nil {
			t.Fatal(err)
		}
		for _, violation := range violations {
			t.Error(violation)
		}
	})

	for _, fixture := range []struct {
		name      string
		file      string
		importDir string
		forbidden bool
	}{
		{"sibling feature", "features/search/handler.go", "features/home", true},
		{"same feature", "features/search/handler.go", "features/search/query", false},
		{"feature importing shared", "features/search/handler.go", "shared/config", false},
		{"shared importing feature", "shared/config/config.go", "features/home", true},
		{"feature importing composition", "features/search/handler.go", "httpapi", true},
		{"HTTP composition", "httpapi/router.go", "features/home", false},
	} {
		t.Run(fixture.name, func(t *testing.T) {
			root := t.TempDir()
			file := filepath.Join(root, fixture.file)
			if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
				t.Fatal(err)
			}
			importPath := modulePath + "/internal/" + fixture.importDir
			source := fmt.Sprintf("package fixture\nimport _ %q\n", importPath)
			if err := os.WriteFile(file, []byte(source), 0o644); err != nil {
				t.Fatal(err)
			}

			violations, err := featureImportViolations(root, modulePath)
			if err != nil {
				t.Fatal(err)
			}
			if fixture.forbidden {
				if len(violations) != 1 || !strings.Contains(violations[0], importPath) {
					t.Fatalf("expected a violation for %q, got %v", importPath, violations)
				}
			} else if len(violations) > 0 {
				t.Fatalf("unexpected violations: %v", violations)
			}
		})
	}
}

func featureImportViolations(root, modulePath string) ([]string, error) {
	files := token.NewFileSet()
	var violations []string
	err := filepath.WalkDir(root, func(file string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() || filepath.Ext(file) != ".go" {
			return nil
		}
		relative, err := filepath.Rel(root, file)
		if err != nil {
			return err
		}
		dir := filepath.ToSlash(filepath.Dir(relative))
		if isHTTPComposition(dir) {
			return nil
		}

		parsed, err := parser.ParseFile(files, file, nil, parser.ImportsOnly)
		if err != nil {
			return err
		}
		fromFeature := featureName(dir)
		for _, spec := range parsed.Imports {
			importPath, err := strconv.Unquote(spec.Path.Value)
			if err != nil {
				return err
			}
			target, isInternal := strings.CutPrefix(importPath, modulePath+"/internal/")
			if !isInternal {
				continue
			}
			toFeature := featureName(target)
			if (toFeature != "" && fromFeature != toFeature) || isHTTPComposition(target) {
				line := files.Position(spec.Pos()).Line
				violations = append(violations, fmt.Sprintf("%s:%d: feature boundary forbids importing %q", relative, line, importPath))
			}
		}
		return nil
	})
	return violations, err
}

func featureName(dir string) string {
	featurePath, ok := strings.CutPrefix(dir, "features/")
	if !ok {
		return ""
	}
	name, _, _ := strings.Cut(featurePath, "/")
	return name
}

func isHTTPComposition(dir string) bool {
	return dir == "httpapi" || strings.HasPrefix(dir, "httpapi/")
}
