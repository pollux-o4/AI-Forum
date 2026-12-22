#!/usr/bin/env node
// 저장소 구조·네이밍·헥사고날 경계 거버넌스 검사(RULE-CORE, RULE-ADR, RULE-SPEC, ADR-0008).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ADR_FILE = /^(ADR-\d{4})--[a-z0-9-]+--(current|stale|review|proposed|rejected)\.md$/;
const SPEC_FILE = /^([A-Z]+-\d{3})--[a-z0-9-]+(?:--retired)?\.md$/;

const ALLOWED_INTERNAL_DIRS = new Set(["domain", "app", "adapters", "webui"]);
const ALLOWED_WEB_SRC_DIRS = new Set(["protocol", "sync", "stage", "hud", "qa", "ui"]);
const ALLOWED_SPEC_DIRS = new Set(["behavior", "data", "quality"]);

/** 한 파일이 여러 책임을 떠안기 시작하는 신호. 넘으면 나눈다. Go는 internal/arch_test.go가 지킨다. */
const MAX_SOURCE_LINES = 350;
const SOURCE_FILE = /(?<!\.test)\.(ts|tsx|mjs)$/;

function listDirs(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function listFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort();
}

export function checkStructure(rootDir) {
  const errors = [];

  // 1. decisions/ 관심사 수(3~5) 및 ADR 파일명·고유 ID 검사 (RULE-CORE, RULE-ADR)
  const decisionGroups = listDirs(path.join(rootDir, "decisions"));
  if (decisionGroups.length < 3 || decisionGroups.length > 5) {
    errors.push(
      `decisions/ 관심사 폴더는 3~5개를 유지한다 (현재 ${decisionGroups.length}개: ${decisionGroups.join(", ")})`,
    );
  }
  const seenAdrIds = new Map();
  for (const group of decisionGroups) {
    const groupDir = path.join(rootDir, "decisions", group);
    for (const file of listFiles(groupDir)) {
      if (file === "README.md") continue;
      const match = ADR_FILE.exec(file);
      if (!match) {
        errors.push(`ADR 파일명 규칙 위반: decisions/${group}/${file}`);
        continue;
      }
      const id = match[1];
      if (seenAdrIds.has(id)) {
        errors.push(`중복 ADR ID (${id}): ${seenAdrIds.get(id)} vs decisions/${group}/${file}`);
      } else {
        seenAdrIds.set(id, `decisions/${group}/${file}`);
      }
    }
  }

  // 2. specs/ 계층 및 Spec 파일명·고유 ID 검사 (RULE-SPEC)
  const specGroups = listDirs(path.join(rootDir, "specs"));
  const seenSpecIds = new Map();
  for (const group of specGroups) {
    if (!ALLOWED_SPEC_DIRS.has(group)) {
      errors.push(`허용되지 않은 specs/ 하위 폴더: specs/${group}`);
      continue;
    }
    const groupDir = path.join(rootDir, "specs", group);
    for (const file of listFiles(groupDir)) {
      if (file === "README.md") continue;
      const match = SPEC_FILE.exec(file);
      if (!match) {
        errors.push(`Spec 파일명 규칙 위반: specs/${group}/${file}`);
        continue;
      }
      const id = match[1];
      if (seenSpecIds.has(id)) {
        errors.push(`중복 Spec ID (${id}): ${seenSpecIds.get(id)} vs specs/${group}/${file}`);
      } else {
        seenSpecIds.set(id, `specs/${group}/${file}`);
      }
    }
  }

  // 3. Go internal/ 헥사고날 최상위 폴더 경계 검사 (ADR-0008)
  for (const dir of listDirs(path.join(rootDir, "internal"))) {
    if (!ALLOWED_INTERNAL_DIRS.has(dir)) {
      errors.push(
        `허용되지 않은 internal/ 최상위 폴더: internal/${dir} (허용: ${[...ALLOWED_INTERNAL_DIRS].join(", ")})`,
      );
    }
  }

  // 4. Web src/ 헥사고날 최상위 폴더 경계 검사 (ADR-0008)
  for (const dir of listDirs(path.join(rootDir, "web", "src"))) {
    if (!ALLOWED_WEB_SRC_DIRS.has(dir)) {
      errors.push(
        `허용되지 않은 web/src/ 최상위 폴더: web/src/${dir} (허용: ${[...ALLOWED_WEB_SRC_DIRS].join(", ")})`,
      );
    }
  }

  // 5. 제품 코드 파일 크기 상한 (RULE-CORE)
  for (const root of [path.join("web", "src"), "scripts"]) {
    const base = path.join(rootDir, root);
    if (!existsSync(base)) continue;
    for (const file of readdirSync(base, { recursive: true })) {
      if (!SOURCE_FILE.test(file)) continue;
      const lines = readFileSync(path.join(base, file), "utf8").split("\n").length - 1;
      if (lines > MAX_SOURCE_LINES) {
        errors.push(`파일이 너무 크다: ${root}/${file} ${lines}줄 (상한 ${MAX_SOURCE_LINES}줄)`);
      }
    }
  }

  return errors;
}

function main() {
  const rootDir = path.resolve(new URL("..", import.meta.url).pathname);
  const errors = checkStructure(rootDir);
  if (errors.length > 0) {
    for (const err of errors) console.error(`구조 위반: ${err}`);
    return false;
  }
  console.log("구조 거버넌스 검사 통과 (decisions, specs, internal, web/src)");
  return true;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main() ? 0 : 1;
}
