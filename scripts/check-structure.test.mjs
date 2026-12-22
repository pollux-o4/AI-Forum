import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { checkStructure } from "./check-structure.mjs";

function withTempRepo(setup) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "aiforum-struct-"));
  try {
    setup(dir);
    return checkStructure(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("check-structure", () => {
  it("passes on the real repository layout", () => {
    const rootDir = path.resolve(new URL("..", import.meta.url).pathname);
    assert.deepEqual(checkStructure(rootDir), []);
  });

  it("rejects duplicate ADR IDs, invalid spec names, and stray hexagonal directories", () => {
    const errors = withTempRepo((dir) => {
      for (const d of [
        "decisions/a",
        "decisions/b",
        "decisions/c",
        "specs/behavior",
        "internal/domain",
        "internal/stray",
        "web/src/protocol",
        "web/src/components",
      ]) {
        mkdirSync(path.join(dir, d), { recursive: true });
      }
      writeFileSync(path.join(dir, "decisions/a/ADR-0001--one--current.md"), "");
      writeFileSync(path.join(dir, "decisions/b/ADR-0001--dup--current.md"), "");
      writeFileSync(path.join(dir, "specs/behavior/bad-name.md"), "");
    });

    assert.equal(errors.length, 4);
    assert.ok(errors.some((e) => e.includes("중복 ADR ID")));
    assert.ok(errors.some((e) => e.includes("Spec 파일명 규칙 위반")));
    assert.ok(errors.some((e) => e.includes("internal/stray")));
    assert.ok(errors.some((e) => e.includes("web/src/components")));
  });

  it("rejects scroll areas made outside scroll.css", () => {
    const errors = withTempRepo((dir) => {
      for (const d of ["decisions/a", "decisions/b", "decisions/c", "web/src/ui/styles"]) {
        mkdirSync(path.join(dir, d), { recursive: true });
      }
      writeFileSync(path.join(dir, "web/src/ui/styles/scroll.css"), ".a { overflow-y: auto; }");
      writeFileSync(path.join(dir, "web/src/ui/styles/fine.css"), ".a { overflow: hidden; }");
      writeFileSync(path.join(dir, "web/src/ui/styles/raw.css"), ".a { overflow: auto; }");
      writeFileSync(path.join(dir, "web/src/App.tsx"), '<p className="lg:overflow-y-auto" />');
    });

    assert.equal(errors.length, 2);
    assert.ok(errors.some((e) => e.includes("raw.css")));
    assert.ok(errors.some((e) => e.includes("App.tsx")));
  });

  it("rejects a screen part without a story beside it", () => {
    const errors = withTempRepo((dir) => {
      for (const d of ["decisions/a", "decisions/b", "decisions/c", "web/src/ui"]) {
        mkdirSync(path.join(dir, d), { recursive: true });
      }
      for (const file of ["Told.tsx", "Told.stories.tsx", "Untold.tsx"]) {
        writeFileSync(path.join(dir, "web/src/ui", file), "");
      }
    });

    assert.deepEqual(errors, ["스토리가 없는 화면 부품: web/src/ui/Untold.tsx"]);
  });
});
