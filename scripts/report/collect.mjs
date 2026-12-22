// 저장소 메타데이터·Git 요약·마일스톤·검증 게이트 수집기.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { classifyLayer, LAYER_ORDER } from "./metrics.mjs";

const MILESTONE_DELIVERABLES = {
  "m1-dev-infra.md": ["mise.toml", "lefthook.yml", "web/biome.json", "scripts/check-structure.mjs"],
  "m2-stack-scaffold.md": [
    "cmd/aiforum/main.go",
    "internal/adapters/http/routes.go",
    "internal/webui/embed.go",
    "web/src/stage/pixelStage.ts",
    "web/src/sync/preloadGuard.ts",
  ],
  "m3-protocol-store.md": [
    "schemas/forum-protocol.json",
    "internal/domain/protocol.go",
    "internal/adapters/sqlite/store.go",
    "internal/adapters/sqlite/migrations.go",
    "web/src/protocol/data_001.test.ts",
  ],
};

export function extractSchemaStats(rootDir) {
  const schemaPath = path.join(rootDir, "schemas", "forum-protocol.json");
  if (!existsSync(schemaPath)) {
    return {
      version: "-",
      totalDefs: 0,
      enumCount: 0,
      objectCount: 0,
      enumNames: [],
      objectNames: [],
    };
  }
  const raw = JSON.parse(readFileSync(schemaPath, "utf8"));
  const defs = raw.$defs ?? {};
  const enumNames = [];
  const objectNames = [];
  for (const [name, def] of Object.entries(defs)) {
    if (Array.isArray(def?.enum) || def?.const !== undefined) {
      enumNames.push(name);
    } else if (def?.type === "object") {
      objectNames.push(name);
    }
  }
  return {
    version: raw["x-schema-version"] ?? "-",
    totalDefs: Object.keys(defs).length,
    enumCount: enumNames.length,
    objectCount: objectNames.length,
    enumNames: enumNames.sort(),
    objectNames: objectNames.sort(),
  };
}

export function extractSqliteTables(rootDir) {
  const migPath = path.join(rootDir, "internal", "adapters", "sqlite", "migrations.go");
  if (!existsSync(migPath)) {
    return { count: 0, tables: [] };
  }
  const source = readFileSync(migPath, "utf8");
  const matches = [...source.matchAll(/CREATE TABLE(?: IF NOT EXISTS)?\s+([a-z0-9_]+)/gi)];
  const tables = [...new Set(matches.map((m) => m[1]))].filter((t) => t !== "schema_migrations");
  return { count: tables.length, tables };
}

function parseMilestoneTitle(mdPath, fallbackName) {
  if (!existsSync(mdPath)) return { code: fallbackName, title: fallbackName };
  const firstLine = readFileSync(mdPath, "utf8").split(/\r?\n/, 1)[0] ?? "";
  const cleaned = firstLine.replace(/^#+\s*/, "").trim();
  const [codePart, titlePart] = cleaned.split(/\s*·\s*/);
  if (titlePart) {
    return { code: codePart.trim(), title: titlePart.trim() };
  }
  return { code: fallbackName.toUpperCase(), title: cleaned || fallbackName };
}

export function extractPlanMilestones(rootDir, goalDir = "goal1-foundation") {
  const dir = path.join(rootDir, "plan", goalDir);
  if (!existsSync(dir)) return { goalDir, goalTitle: goalDir, milestones: [] };

  let goalTitle = goalDir;
  const readmePath = path.join(dir, "README.md");
  if (existsSync(readmePath)) {
    const firstLine = readFileSync(readmePath, "utf8").split(/\r?\n/, 1)[0] ?? "";
    goalTitle = firstLine.replace(/^#+\s*/, "").trim() || goalDir;
  }

  const files = readdirSync(dir)
    .filter((f) => /^m\d+-.*\.md$/.test(f))
    .sort();

  const milestones = files.map((file) => {
    const { code, title } = parseMilestoneTitle(path.join(dir, file), file.replace(/\.md$/, ""));
    const checks = MILESTONE_DELIVERABLES[file] ?? [];
    const present = checks.filter((rel) => existsSync(path.join(rootDir, rel)));
    let status = "pending";
    if (checks.length > 0 && present.length === checks.length) {
      status = "done";
    } else if (present.length > 0) {
      status = "in_progress";
    }
    return {
      file,
      code,
      title,
      status,
      deliverablesPresent: present.length,
      deliverablesTotal: checks.length,
      deliverables: checks.map((rel) => ({
        path: rel,
        exists: existsSync(path.join(rootDir, rel)),
      })),
    };
  });

  return { goalDir, goalTitle, milestones };
}

function runGit(rootDir, args) {
  return execFileSync("git", args, {
    cwd: rootDir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function resolveDefaultRange(rootDir) {
  try {
    const ahead = runGit(rootDir, ["rev-list", "--count", "origin/dev..HEAD"]);
    if (Number(ahead) > 0) return "origin/dev..HEAD";
  } catch {
    // origin/dev가 없는 환경 폴백
  }
  try {
    const total = Number(runGit(rootDir, ["rev-list", "--count", "HEAD"]));
    if (total > 3) return "HEAD~3..HEAD";
    return "HEAD";
  } catch {
    return "HEAD";
  }
}

export function collectGitSummary(rootDir, requestedRange) {
  let branch = "detached";
  try {
    branch = runGit(rootDir, ["rev-parse", "--abbrev-ref", "HEAD"]) || "detached";
  } catch {
    branch = "unknown";
  }

  let aheadCount = 0;
  try {
    aheadCount = Number(runGit(rootDir, ["rev-list", "--count", "origin/dev..HEAD"])) || 0;
  } catch {
    aheadCount = 0;
  }

  const range = requestedRange || resolveDefaultRange(rootDir);
  const logArgs = range === "HEAD" ? ["log", "-n", "5"] : ["log", "--no-merges", range];
  let rawLog = "";
  try {
    rawLog = runGit(rootDir, [...logArgs, "--format=%h%x00%s%x00%cs%x1e"]);
  } catch {
    rawLog = "";
  }

  const commits = rawLog
    .split("\x1e")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [hash, subject, date] = entry.split("\x00");
      let filesChanged = 0;
      let insertions = 0;
      let deletions = 0;
      try {
        const numstat = runGit(rootDir, ["show", "--numstat", "--format=", hash]);
        for (const line of numstat.split(/\r?\n/)) {
          if (!line.trim()) continue;
          const [add, del] = line.split("\t");
          filesChanged += 1;
          insertions += add === "-" ? 0 : Number(add) || 0;
          deletions += del === "-" ? 0 : Number(del) || 0;
        }
      } catch {
        // 통계 조회 실패 시 0 유지
      }
      return { hash, subject, date, filesChanged, insertions, deletions };
    });

  const layerMap = new Map();
  let totalFiles = 0;
  let totalInsertions = 0;
  let totalDeletions = 0;

  try {
    const diffArgs =
      range === "HEAD" ? ["show", "--numstat", "--format=", "HEAD"] : ["diff", "--numstat", range];
    const diffOut = runGit(rootDir, diffArgs);
    for (const line of diffOut.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const [addRaw, delRaw, filePath] = line.split("\t");
      const add = addRaw === "-" ? 0 : Number(addRaw) || 0;
      const del = delRaw === "-" ? 0 : Number(delRaw) || 0;
      const layer = classifyLayer(filePath);
      const prev = layerMap.get(layer) ?? { layer, files: 0, insertions: 0, deletions: 0 };
      prev.files += 1;
      prev.insertions += add;
      prev.deletions += del;
      layerMap.set(layer, prev);
      totalFiles += 1;
      totalInsertions += add;
      totalDeletions += del;
    }
  } catch {
    // 범위 diff 실패 시 빈 레이어 유지
  }

  const layers = [...layerMap.values()].sort((a, b) => {
    if (b.insertions !== a.insertions) return b.insertions - a.insertions;
    return LAYER_ORDER.indexOf(a.layer) - LAYER_ORDER.indexOf(b.layer);
  });

  return {
    branch,
    range,
    aheadCount,
    commitCount: commits.length,
    totalFiles,
    totalInsertions,
    totalDeletions,
    commits,
    layers,
  };
}

function summarizeOutput(stdout) {
  const lines = String(stdout ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.slice(-2).join(" · ").slice(0, 80);
}

const VERIFY_SPECS = [
  {
    id: "commit-policy",
    label: "커밋 정책",
    cmd: "node",
    args: ["scripts/commit-policy.mjs", "--range", "origin/main..HEAD"],
  },
  { id: "structure", label: "구조 거버넌스", cmd: "node", args: ["scripts/check-structure.mjs"] },
  { id: "go-test", label: "Go 테스트 (-race)", cmd: "go", args: ["test", "-race", "./..."] },
  {
    id: "web-checks",
    label: "Web 정적 검사",
    cmd: "sh",
    args: [
      "-c",
      "pnpm --dir web check:biome && pnpm --dir web check:types && pnpm --dir web check:knip && pnpm --dir web check:deps",
    ],
  },
  { id: "web-test", label: "Web 단위 테스트", cmd: "pnpm", args: ["--dir", "web", "test"] },
  {
    id: "script-test",
    label: "스크립트 테스트",
    cmd: "sh",
    args: ["-c", "node --test scripts/*.test.mjs"],
  },
];

function formatVerifyDetail(id, out) {
  if (id === "go-test") return `${out.split(/\r?\n/).filter((l) => l.startsWith("ok ")).length} pkgs ok`;
  if (id === "web-test") return out.match(/Tests\s+\d+\s+passed/)?.[0] ?? "passed";
  if (id === "script-test") return out.match(/pass\s+\d+/)?.[0] ?? "passed";
  if (id === "web-checks") return "biome · tsc · knip · depcruise";
  return summarizeOutput(out) || "통과";
}

export function runVerificationChecks(rootDir) {
  return VERIFY_SPECS.map((spec) => {
    const start = Date.now();
    try {
      const out = execFileSync(spec.cmd, spec.args, {
        cwd: rootDir,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      return {
        id: spec.id,
        label: spec.label,
        ok: true,
        durationMs: Date.now() - start,
        detail: formatVerifyDetail(spec.id, out),
      };
    } catch (error) {
      return {
        id: spec.id,
        label: spec.label,
        ok: false,
        durationMs: Date.now() - start,
        detail: summarizeOutput(error?.stderr || error?.stdout || error?.message) || "실패",
      };
    }
  });
}

export function collectReportData(rootDir, options = {}) {
  const goalDir = options.goal || "goal1-foundation";
  return {
    generatedAt: new Date().toISOString().slice(0, 16).replace("T", " "),
    goal: extractPlanMilestones(rootDir, goalDir),
    git: collectGitSummary(rootDir, options.range),
    schema: extractSchemaStats(rootDir),
    sqlite: extractSqliteTables(rootDir),
    checks: options.verify ? runVerificationChecks(rootDir) : [],
  };
}
