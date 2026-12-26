#!/usr/bin/env node
// 저장소 구조·네이밍·헥사고날 경계 거버넌스 검사(RULE-CORE, RULE-ADR, RULE-SPEC, ADR-0008).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ADR_FILE = /^(ADR-\d{4})--[a-z0-9-]+--(current|stale|review|proposed|rejected)\.md$/;
const SPEC_FILE = /^([A-Z]+-\d{3})--[a-z0-9-]+(?:--retired)?\.md$/;

const ALLOWED_INTERNAL_DIRS = new Set(["domain", "app", "adapters", "webui"]);
const ALLOWED_WEB_SRC_DIRS = new Set(["protocol", "sync", "stage", "hud", "qa", "ais", "room", "lobby", "ui"]);
const ALLOWED_SPEC_DIRS = new Set(["behavior", "data", "quality"]);

/** 화면 부품 폴더. 부품마다 상태를 보여 주는 스토리를 곁에 둔다 (ADR-0014). */
const STORY_DIRS = ["ui", "hud", "qa", "ais", "room", "lobby"];

/** 스크롤 영역은 한 파일에서만 만든다. 흩어지면 스크롤바 때문에 화면이 다시 흔들린다 (PERF-002). */
const SCROLL_SOURCE = path.join("ui", "styles", "scroll.css");
const RAW_SCROLL =
  /\boverflow(?:-[xy])?-(?:auto|scroll)\b|\boverflow(?:-[xy])?\s*:\s*(?:auto|scroll)\b|\boverflow[XY]?:\s*["'](?:auto|scroll)/;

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

/** decisions/ 관심사 수(3~5) 및 ADR 파일명·고유 ID 검사 (RULE-CORE, RULE-ADR) */
function checkDecisions(rootDir) {
  const errors = [];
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
  return errors;
}

/** specs/ 계층 및 Spec 파일명·고유 ID 검사 (RULE-SPEC) */
function checkSpecs(rootDir) {
  const errors = [];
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
  return errors;
}

/** Go internal/ 헥사고날 최상위 폴더 경계 검사 (ADR-0008) */
function checkInternalDirs(rootDir) {
  const errors = [];
  for (const dir of listDirs(path.join(rootDir, "internal"))) {
    if (!ALLOWED_INTERNAL_DIRS.has(dir)) {
      errors.push(
        `허용되지 않은 internal/ 최상위 폴더: internal/${dir} (허용: ${[...ALLOWED_INTERNAL_DIRS].join(", ")})`,
      );
    }
  }
  return errors;
}

/** Web src/ 헥사고날 최상위 폴더 경계 검사 (ADR-0008) */
function checkWebSrcDirs(rootDir) {
  const errors = [];
  for (const dir of listDirs(path.join(rootDir, "web", "src"))) {
    if (!ALLOWED_WEB_SRC_DIRS.has(dir)) {
      errors.push(
        `허용되지 않은 web/src/ 최상위 폴더: web/src/${dir} (허용: ${[...ALLOWED_WEB_SRC_DIRS].join(", ")})`,
      );
    }
  }
  return errors;
}

/** 화면 부품과 스토리의 짝 (ADR-0014) */
function checkStories(rootDir) {
  const errors = [];
  for (const dir of STORY_DIRS) {
    const files = new Set(listFiles(path.join(rootDir, "web", "src", dir)));
    for (const file of files) {
      if (!file.endsWith(".tsx") || file.endsWith(".stories.tsx")) continue;
      if (files.has(file.replace(/\.tsx$/, ".stories.tsx"))) continue;
      errors.push(`스토리가 없는 화면 부품: web/src/${dir}/${file}`);
    }
  }
  return errors;
}

/** 제품 코드 파일 크기 상한 (RULE-CORE) */
function checkFileSizes(rootDir) {
  const errors = [];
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

/** 스크롤 영역의 단일 원본 (PERF-002) */
function checkScrollSource(rootDir) {
  const errors = [];
  const webSrc = path.join(rootDir, "web", "src");
  for (const file of existsSync(webSrc) ? readdirSync(webSrc, { recursive: true }) : []) {
    if (!/\.(css|tsx?)$/.test(file) || file === SCROLL_SOURCE) continue;
    if (!RAW_SCROLL.test(readFileSync(path.join(webSrc, file), "utf8"))) continue;
    errors.push(
      `스크롤을 직접 켰다: web/src/${file} (scroll.css의 scroll-area·scroll-list를 쓴다)`,
    );
  }
  return errors;
}

const CHECKS = [
  checkDecisions,
  checkSpecs,
  checkInternalDirs,
  checkWebSrcDirs,
  checkStories,
  checkFileSizes,
  checkScrollSource,
];

export function checkStructure(rootDir) {
  return CHECKS.flatMap((check) => check(rootDir));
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
