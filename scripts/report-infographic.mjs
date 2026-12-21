#!/usr/bin/env node
// 작업 결과·아키텍처·검증 지표를 HTML 인포그래픽 보고서로 생성하는 자동화 스크립트.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const LAYER_ORDER = [
  "데이터 계약 (Schema)",
  "Go 도메인 코어",
  "Go 오케스트레이션",
  "SQLite 영속 어댑터",
  "Mock · MCP 어댑터",
  "HTTP · WebSocket · 배선",
  "TS 프로토콜",
  "2D Pixel 무대 · 동기화",
  "Q&A 보드 · Director HUD",
  "앱 셸 · PWA",
  "자동화 · CI",
  "문서 · 명세",
  "기타",
];

const MILESTONE_DELIVERABLES = {
  "m1-dev-infra.md": ["mise.toml", "lefthook.yml", "web/biome.json", "scripts/check-structure.mjs"],
  "m2-stack-scaffold.md": [
    "cmd/aiforum/main.go",
    "internal/adapters/http/handler.go",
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

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function classifyLayer(filePath) {
  const normalized = String(filePath ?? "").replaceAll("\\", "/");
  if (normalized.startsWith("schemas/")) return "데이터 계약 (Schema)";
  if (normalized.startsWith("internal/domain/")) return "Go 도메인 코어";
  if (normalized.startsWith("internal/app/")) return "Go 오케스트레이션";
  if (normalized.startsWith("internal/adapters/sqlite/")) return "SQLite 영속 어댑터";
  if (
    normalized.startsWith("internal/adapters/mock/") ||
    normalized.startsWith("internal/adapters/mcp/")
  ) {
    return "Mock · MCP 어댑터";
  }
  if (normalized.startsWith("web/src/protocol/")) return "TS 프로토콜";
  if (normalized.startsWith("web/src/stage/") || normalized.startsWith("web/src/sync/")) {
    return "2D Pixel 무대 · 동기화";
  }
  if (normalized.startsWith("web/src/qa/") || normalized.startsWith("web/src/hud/")) {
    return "Q&A 보드 · Director HUD";
  }
  if (
    normalized.startsWith("web/src/App.tsx") ||
    normalized.startsWith("web/src/index.css") ||
    normalized === "web/index.html" ||
    normalized === "web/vite.config.ts" ||
    normalized.startsWith("web/public/") ||
    normalized === "web/package.json" ||
    normalized === "web/pnpm-lock.yaml"
  ) {
    return "앱 셸 · PWA";
  }
  if (
    normalized.startsWith("cmd/") ||
    normalized.startsWith("internal/adapters/http/") ||
    normalized === "go.mod" ||
    normalized === "go.sum"
  ) {
    return "HTTP · WebSocket · 배선";
  }
  if (
    normalized.startsWith("scripts/") ||
    normalized === "mise.toml" ||
    normalized === "lefthook.yml" ||
    normalized === ".gitignore" ||
    normalized.startsWith(".github/")
  ) {
    return "자동화 · CI";
  }
  if (
    normalized.startsWith("plan/") ||
    normalized.startsWith("specs/") ||
    normalized.startsWith("decisions/") ||
    normalized.startsWith("architecture/") ||
    normalized.startsWith("operations/")
  ) {
    return "문서 · 명세";
  }
  return "기타";
}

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
  const matches = [...source.matchAll(/CREATE TABLE IF NOT EXISTS\s+([a-z0-9_]+)/gi)];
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
      range === "HEAD"
        ? ["show", "--numstat", "--format=", "HEAD"]
        : ["diff", "--numstat", range];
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

export function runVerificationChecks(rootDir) {
  const specs = [
    {
      id: "commit-policy",
      label: "커밋 정책",
      cmd: "node",
      args: ["scripts/commit-policy.mjs", "--range", "origin/main..HEAD"],
    },
    {
      id: "structure",
      label: "구조 거버넌스",
      cmd: "node",
      args: ["scripts/check-structure.mjs"],
    },
    {
      id: "go-test",
      label: "Go 테스트 (-race)",
      cmd: "go",
      args: ["test", "-race", "./..."],
    },
    {
      id: "web-checks",
      label: "Web 정적 검사",
      cmd: "sh",
      args: [
        "-c",
        "pnpm --dir web check:biome && pnpm --dir web check:types && pnpm --dir web check:knip && pnpm --dir web check:deps",
      ],
    },
    {
      id: "web-test",
      label: "Web 단위 테스트",
      cmd: "pnpm",
      args: ["--dir", "web", "test"],
    },
    {
      id: "script-test",
      label: "스크립트 테스트",
      cmd: "sh",
      args: ["-c", "node --test scripts/*.test.mjs"],
    },
  ];

  return specs.map((spec) => {
    const start = Date.now();
    try {
      const out = execFileSync(spec.cmd, spec.args, {
        cwd: rootDir,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      const detail =
        spec.id === "go-test"
          ? `${out.split(/\r?\n/).filter((l) => l.startsWith("ok ")).length} pkgs ok`
          : spec.id === "web-test"
            ? (out.match(/Tests\s+\d+\s+passed/)?.[0] ?? "passed")
            : spec.id === "script-test"
              ? (out.match(/pass\s+\d+/)?.[0] ?? "passed")
              : spec.id === "web-checks"
                ? "biome · tsc · knip · depcruise"
                : summarizeOutput(out) || "통과";
      return {
        id: spec.id,
        label: spec.label,
        ok: true,
        durationMs: Date.now() - start,
        detail,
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
  const git = collectGitSummary(rootDir, options.range);
  const plan = extractPlanMilestones(rootDir, goalDir);
  const schema = extractSchemaStats(rootDir);
  const sqlite = extractSqliteTables(rootDir);
  const checks = options.verify ? runVerificationChecks(rootDir) : [];

  return {
    generatedAt: new Date().toISOString().slice(0, 16).replace("T", " "),
    goal: plan,
    git,
    schema,
    sqlite,
    checks,
  };
}

function chartColorVar(index) {
  const vars = [
    "var(--chart-1)",
    "var(--chart-2)",
    "var(--chart-3)",
    "var(--chart-4)",
    "var(--chart-5)",
    "var(--chart-6)",
  ];
  return vars[index % vars.length];
}

function milestoneBadge(status) {
  if (status === "done") return { text: "완료", color: "var(--success)" };
  if (status === "in_progress") return { text: "진행", color: "var(--warning)" };
  return { text: "대기", color: "var(--muted-foreground)" };
}

function buildLayerBar(layers, totalInsertions) {
  if (!layers.length || totalInsertions <= 0) {
    return `<div class="text-xs text-[var(--muted-foreground)]">변경된 레이어 통계가 없습니다.</div>`;
  }
  const segments = layers
    .map((layer, idx) => {
      const pct = Math.max(2, (layer.insertions / totalInsertions) * 100);
      const color = chartColorVar(idx);
      return `<div title="${escapeHtml(layer.layer)}: +${layer.insertions} / -${layer.deletions}" style="width:${pct.toFixed(2)}%;background:${color};" class="h-full first:rounded-l-full last:rounded-r-full"></div>`;
    })
    .join("");

  const legend = layers
    .slice(0, 6)
    .map((layer, idx) => {
      const color = chartColorVar(idx);
      return `<span class="inline-flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]"><span class="inline-block h-2 w-2 rounded-full shrink-0" style="background:${color};"></span><span class="text-[var(--foreground)] font-medium">${escapeHtml(layer.layer)}</span><span class="tabular-nums">+${layer.insertions}</span></span>`;
    })
    .join("");

  return `<div class="space-y-2">
    <div class="flex h-3 w-full overflow-hidden rounded-full bg-[var(--card-border)]">${segments}</div>
    <div class="flex flex-wrap gap-x-3 gap-y-1">${legend}</div>
  </div>`;
}

function buildArchitectureSvg(data) {
  return `<svg viewBox="0 0 640 168" class="w-full h-auto" role="img" aria-label="DATA-001 헥사고날 데이터 흐름도">
    <defs>
      <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" style="fill:var(--muted-foreground);" />
      </marker>
    </defs>
    <rect x="8" y="46" width="142" height="76" rx="10" style="fill:var(--card);stroke:var(--chart-1);" stroke-width="1.5" />
    <text x="79" y="72" text-anchor="middle" font-size="11" font-weight="700" style="fill:var(--chart-1);">SSoT 계약</text>
    <text x="79" y="90" text-anchor="middle" font-size="11" style="fill:var(--foreground);">forum-protocol.json</text>
    <text x="79" y="108" text-anchor="middle" font-size="10" style="fill:var(--muted-foreground);">v${escapeHtml(data.schema.version)} · ${data.schema.enumCount}E / ${data.schema.objectCount}O</text>

    <line x1="150" y1="68" x2="196" y2="48" style="stroke:var(--muted-foreground);" stroke-width="1.4" marker-end="url(#arrow)" />
    <line x1="150" y1="100" x2="196" y2="120" style="stroke:var(--muted-foreground);" stroke-width="1.4" marker-end="url(#arrow)" />

    <rect x="200" y="12" width="148" height="64" rx="10" style="fill:var(--card);stroke:var(--chart-2);" stroke-width="1.5" />
    <text x="274" y="34" text-anchor="middle" font-size="11" font-weight="700" style="fill:var(--chart-2);">Go 도메인 코어</text>
    <text x="274" y="51" text-anchor="middle" font-size="11" style="fill:var(--foreground);">internal/domain</text>
    <text x="274" y="66" text-anchor="middle" font-size="10" style="fill:var(--muted-foreground);">stdlib 전용 · ForumStore</text>

    <rect x="200" y="92" width="148" height="64" rx="10" style="fill:var(--card);stroke:var(--chart-3);" stroke-width="1.5" />
    <text x="274" y="114" text-anchor="middle" font-size="11" font-weight="700" style="fill:var(--chart-3);">TS 프로토콜</text>
    <text x="274" y="131" text-anchor="middle" font-size="11" style="fill:var(--foreground);">web/src/protocol</text>
    <text x="274" y="146" text-anchor="middle" font-size="10" style="fill:var(--muted-foreground);">순수 타입 · 검증기 · 패리티</text>

    <line x1="348" y1="44" x2="394" y2="44" style="stroke:var(--muted-foreground);" stroke-width="1.4" marker-end="url(#arrow)" />
    <line x1="348" y1="124" x2="496" y2="124" stroke-dasharray="4 3" style="stroke:var(--muted-foreground);" stroke-width="1.2" />
    <line x1="496" y1="124" x2="496" y2="96" stroke-dasharray="4 3" style="stroke:var(--muted-foreground);" stroke-width="1.2" marker-end="url(#arrow)" />

    <rect x="398" y="12" width="142" height="64" rx="10" style="fill:var(--card);stroke:var(--chart-4);" stroke-width="1.5" />
    <text x="469" y="34" text-anchor="middle" font-size="11" font-weight="700" style="fill:var(--chart-4);">SQLite 어댑터</text>
    <text x="469" y="51" text-anchor="middle" font-size="11" style="fill:var(--foreground);">modernc.org/sqlite</text>
    <text x="469" y="66" text-anchor="middle" font-size="10" style="fill:var(--muted-foreground);">Pure Go · ${data.sqlite.count} 테이블</text>

    <line x1="540" y1="44" x2="562" y2="44" style="stroke:var(--muted-foreground);" stroke-width="1.4" />
    <line x1="562" y1="44" x2="562" y2="84" style="stroke:var(--muted-foreground);" stroke-width="1.4" />
    <rect x="498" y="66" width="134" height="58" rx="10" style="fill:var(--card);stroke:var(--success);" stroke-width="1.5" />
    <text x="565" y="88" text-anchor="middle" font-size="11" font-weight="700" style="fill:var(--success);">단일 바이너리</text>
    <text x="565" y="104" text-anchor="middle" font-size="11" style="fill:var(--foreground);">cmd/aiforum</text>
    <text x="565" y="117" text-anchor="middle" font-size="10" style="fill:var(--muted-foreground);">go:embed + -db</text>
  </svg>`;
}

export function renderInlineHtml(data) {
  const passedChecks = data.checks.filter((c) => c.ok).length;
  const checkValue = data.checks.length > 0 ? `${passedChecks}/${data.checks.length}` : "미실행";
  const allChecksOk = data.checks.length > 0 && passedChecks === data.checks.length;
  const doneMilestones = data.goal.milestones.filter((m) => m.status === "done").length;

  const statusText =
    data.checks.length > 0
      ? allChecksOk
        ? `Goal 1 완료 · 검증 ${passedChecks}/${data.checks.length}`
        : `검증 실패 포함 (${passedChecks}/${data.checks.length})`
      : `${data.goal.milestones.length ? `${doneMilestones}/${data.goal.milestones.length} 마일스톤` : "보고서"}`;
  const statusColor =
    data.checks.length > 0 && !allChecksOk ? "var(--error)" : "var(--success)";

  const milestoneSteps = data.goal.milestones
    .map((m, idx) => {
      const badge = milestoneBadge(m.status);
      const isDone = m.status === "done";
      return `<div class="flex-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-2 min-w-0">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-semibold text-[var(--foreground)] truncate">${escapeHtml(m.code)}</span>
          <span class="text-xs font-semibold shrink-0" style="color:${badge.color};">${isDone ? "✓ " : ""}${badge.text}</span>
        </div>
        <div class="mt-0.5 text-xs text-[var(--muted-foreground)] truncate">${escapeHtml(m.title)}</div>
        <div class="mt-1.5 h-1.5 w-full rounded-full bg-[var(--card-border)] overflow-hidden">
          <div class="h-full rounded-full" style="width:${m.deliverablesTotal ? Math.round((m.deliverablesPresent / m.deliverablesTotal) * 100) : 0}%;background:${chartColorVar(idx)};"></div>
        </div>
      </div>`;
    })
    .join("");

  const tablePills = data.sqlite.tables
    .map(
      (name) =>
        `<div class="rounded-md border border-[var(--card-border)] bg-[var(--card)] px-2 py-1.5 text-xs font-mono text-[var(--foreground)] truncate">${escapeHtml(name)}</div>`,
    )
    .join("");

  const commitCards = data.git.commits
    .slice(0, 4)
    .map(
      (c) => `<div class="flex items-center justify-between gap-2 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1.5">
        <div class="flex items-center gap-2 min-w-0">
          <span class="font-mono text-xs shrink-0" style="color:var(--chart-1);">${escapeHtml(c.hash)}</span>
          <span class="text-xs text-[var(--foreground)] truncate">${escapeHtml(c.subject)}</span>
        </div>
        <span class="text-xs font-mono tabular-nums shrink-0 text-[var(--muted-foreground)]">+${c.insertions} / -${c.deletions}</span>
      </div>`,
    )
    .join("");

  const gatePills =
    data.checks.length > 0
      ? data.checks
          .map(
            (c) => `<div class="rounded-md border border-[var(--card-border)] bg-[var(--card)] px-2 py-1.5 flex items-center justify-between gap-2">
              <span class="text-xs text-[var(--foreground)] truncate">${escapeHtml(c.label)}</span>
              <span class="text-xs font-semibold shrink-0" style="color:${c.ok ? "var(--success)" : "var(--error)"};">${c.ok ? "PASS" : "FAIL"}</span>
            </div>`,
          )
          .join("")
      : `<div class="col-span-2 text-xs text-[var(--muted-foreground)]">실시간 검증 배지를 보려면 <code>--verify</code> 옵션을 붙여 실행하세요.</div>`;

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <script src="https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js"></script>
</head>
<body class="bg-transparent text-[var(--foreground)] antialiased p-0 m-0">
  <div class="py-2 space-y-2.5">
    <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--card-border)]">
      <div class="flex items-center gap-2 min-w-0">
        <span class="text-xs font-bold text-[var(--foreground)] truncate">Goal 1 인포그래픽</span>
        <span class="rounded-full border border-[var(--card-border)] px-2 py-0.5 text-xs font-mono text-[var(--muted-foreground)]">${escapeHtml(data.git.branch)} · ${escapeHtml(data.git.range)}</span>
        <span class="rounded-full px-2 py-0.5 text-xs font-semibold" style="color:${statusColor};border:1px solid ${statusColor};">${escapeHtml(statusText)}</span>
      </div>
      <div class="inline-flex rounded-lg border border-[var(--card-border)] p-0.5 gap-0.5" role="tablist">
        <button type="button" data-tab="summary" class="tab-btn rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer">요약 · 지표</button>
        <button type="button" data-tab="arch" class="tab-btn rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer">아키텍처 · DB</button>
        <button type="button" data-tab="commits" class="tab-btn rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer">커밋 · 검증</button>
      </div>
    </div>

    <section data-panel="summary" class="space-y-2.5">
      <div class="grid grid-cols-4 gap-2">
        <div class="rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-2">
          <div class="text-xs text-[var(--muted-foreground)]">커밋 / 변경</div>
          <div class="mt-0.5 text-base font-bold tabular-nums text-[var(--foreground)]">${data.git.commitCount}건</div>
          <div class="text-xs tabular-nums" style="color:var(--chart-1);">+${data.git.totalInsertions} / -${data.git.totalDeletions}</div>
        </div>
        <div class="rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-2">
          <div class="text-xs text-[var(--muted-foreground)]">Schema v${escapeHtml(data.schema.version)}</div>
          <div class="mt-0.5 text-base font-bold tabular-nums text-[var(--foreground)]">${data.schema.totalDefs}종</div>
          <div class="text-xs text-[var(--muted-foreground)]">Enum ${data.schema.enumCount} · Obj ${data.schema.objectCount}</div>
        </div>
        <div class="rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-2">
          <div class="text-xs text-[var(--muted-foreground)]">SQLite 테이블</div>
          <div class="mt-0.5 text-base font-bold tabular-nums text-[var(--foreground)]">${data.sqlite.count}개</div>
          <div class="text-xs text-[var(--muted-foreground)]">Pure Go · CGO 0</div>
        </div>
        <div class="rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-2">
          <div class="text-xs text-[var(--muted-foreground)]">검증 게이트</div>
          <div class="mt-0.5 text-base font-bold tabular-nums" style="color:${data.checks.length > 0 && allChecksOk ? "var(--success)" : "var(--foreground)"};">${escapeHtml(checkValue)}</div>
          <div class="text-xs text-[var(--muted-foreground)]">${data.checks.length > 0 ? "실시간 실행" : "--verify 대기"}</div>
        </div>
      </div>
      <div class="flex gap-2">${milestoneSteps}</div>
      <div class="rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-3 py-2.5">
        <div class="flex items-center justify-between mb-1.5">
          <span class="text-xs font-semibold text-[var(--foreground)]">레이어별 변경 비중</span>
          <span class="text-xs text-[var(--muted-foreground)] tabular-nums">${data.git.totalFiles}개 파일</span>
        </div>
        ${buildLayerBar(data.git.layers, data.git.totalInsertions)}
      </div>
    </section>

    <section data-panel="arch" class="hidden space-y-2">
      <div class="rounded-lg border border-[var(--card-border)] bg-[var(--card)] p-2">
        ${buildArchitectureSvg(data)}
      </div>
      <div>
        <div class="text-xs font-semibold text-[var(--muted-foreground)] mb-1.5">SQLite 스키마 (${data.sqlite.count} 테이블 · ON DELETE CASCADE)</div>
        <div class="grid grid-cols-3 gap-1.5">${tablePills}</div>
      </div>
    </section>

    <section data-panel="commits" class="hidden space-y-2.5">
      <div class="space-y-1.5">${commitCards}</div>
      <div class="grid grid-cols-3 gap-1.5">${gatePills}</div>
      <div class="text-xs text-[var(--muted-foreground)]">
        로컬 상태: <span class="font-medium text-[var(--foreground)]">${escapeHtml(data.git.branch)}</span> (origin/dev 대비 +${data.git.aheadCount} 커밋, 원격 push · PR 미실행)
      </div>
    </section>
  </div>
  <script>
    const buttons = document.querySelectorAll('.tab-btn');
    const panels = document.querySelectorAll('[data-panel]');
    function activate(tab) {
      buttons.forEach((btn) => {
        const active = btn.dataset.tab === tab;
        btn.style.background = active ? 'var(--primary)' : 'transparent';
        btn.style.color = active ? 'var(--primary-foreground)' : 'var(--muted-foreground)';
      });
      panels.forEach((panel) => {
        panel.classList.toggle('hidden', panel.dataset.panel !== tab);
      });
    }
    buttons.forEach((btn) => btn.addEventListener('click', () => activate(btn.dataset.tab)));
    activate('summary');
  </script>
</body>
</html>
`;
}

export function renderArtifactHtml(data) {
  const passedChecks = data.checks.filter((c) => c.ok).length;
  const allChecksOk = data.checks.length > 0 && passedChecks === data.checks.length;

  const milestoneCards = data.goal.milestones
    .map((m, idx) => {
      const badge = milestoneBadge(m.status);
      const pct = m.deliverablesTotal
        ? Math.round((m.deliverablesPresent / m.deliverablesTotal) * 100)
        : 0;
      const items = m.deliverables
        .map(
          (d) => `<li class="flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
            <span style="color:${d.exists ? "var(--success)" : "var(--warning)"};">${d.exists ? "●" : "○"}</span>
            <span class="font-mono truncate">${escapeHtml(d.path)}</span>
          </li>`,
        )
        .join("");
      return `<div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 flex flex-col gap-3">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="text-xs font-mono text-[var(--muted-foreground)]">${escapeHtml(m.code)}</div>
            <div class="text-sm font-bold text-[var(--foreground)] mt-0.5">${escapeHtml(m.title)}</div>
          </div>
          <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold shrink-0" style="color:${badge.color};border:1px solid ${badge.color};">${badge.text}</span>
        </div>
        <div class="space-y-1">
          <div class="flex justify-between text-xs text-[var(--muted-foreground)]">
            <span>핵심 산출물</span>
            <span class="tabular-nums font-medium text-[var(--foreground)]">${m.deliverablesPresent}/${m.deliverablesTotal} (${pct}%)</span>
          </div>
          <div class="h-2 w-full rounded-full bg-[var(--card-border)] overflow-hidden">
            <div class="h-full rounded-full" style="width:${pct}%;background:${chartColorVar(idx)};"></div>
          </div>
        </div>
        <ul class="space-y-1">${items}</ul>
      </div>`;
    })
    .join("");

  const layerRows = data.git.layers
    .map((layer, idx) => {
      const pct =
        data.git.totalInsertions > 0
          ? Math.max(2, (layer.insertions / data.git.totalInsertions) * 100)
          : 0;
      return `<div class="space-y-1">
        <div class="flex items-center justify-between text-xs">
          <span class="font-medium text-[var(--foreground)]">${escapeHtml(layer.layer)}</span>
          <span class="font-mono tabular-nums text-[var(--muted-foreground)]">${layer.files} files · +${layer.insertions} / -${layer.deletions}</span>
        </div>
        <div class="h-2.5 w-full rounded-full bg-[var(--card-border)] overflow-hidden">
          <div class="h-full rounded-full" style="width:${pct.toFixed(2)}%;background:${chartColorVar(idx)};"></div>
        </div>
      </div>`;
    })
    .join("");

  const commitRows = data.git.commits
    .map(
      (c, idx) => `<div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--card)] px-4 py-3">
        <div class="flex items-center gap-3 min-w-0">
          <span class="inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold shrink-0" style="background:${chartColorVar(idx)};color:var(--primary-foreground);">${idx + 1}</span>
          <div class="min-w-0">
            <div class="text-sm font-semibold text-[var(--foreground)] truncate">${escapeHtml(c.subject)}</div>
            <div class="text-xs font-mono text-[var(--muted-foreground)]">${escapeHtml(c.hash)} · ${escapeHtml(c.date)} · ${c.filesChanged}개 파일</div>
          </div>
        </div>
        <div class="font-mono text-xs tabular-nums flex items-center gap-2 shrink-0">
          <span style="color:var(--success);">+${c.insertions}</span>
          <span style="color:var(--error);">-${c.deletions}</span>
        </div>
      </div>`,
    )
    .join("");

  const checkCards =
    data.checks.length > 0
      ? data.checks
          .map(
            (c) => `<div class="rounded-lg border border-[var(--border)] bg-[var(--card)] px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="text-xs font-semibold text-[var(--foreground)]">${escapeHtml(c.label)}</div>
                <div class="text-xs text-[var(--muted-foreground)] truncate">${escapeHtml(c.detail)} (${c.durationMs}ms)</div>
              </div>
              <span class="rounded-full px-2 py-0.5 text-xs font-bold shrink-0" style="color:${c.ok ? "var(--success)" : "var(--error)"};border:1px solid ${c.ok ? "var(--success)" : "var(--error)"};">${c.ok ? "PASS" : "FAIL"}</span>
            </div>`,
          )
          .join("")
      : `<div class="col-span-full rounded-lg border border-[var(--border)] bg-[var(--card)] p-4 text-xs text-[var(--muted-foreground)]">실시간 검증 결과가 없습니다. <code>node scripts/report-infographic.mjs --verify</code>로 다시 생성하세요.</div>`;

  const tableCards = data.sqlite.tables
    .map(
      (name, idx) => `<div class="rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 flex items-center gap-2">
        <span class="inline-block h-2 w-2 rounded-full shrink-0" style="background:${chartColorVar(idx)};"></span>
        <span class="font-mono text-xs font-medium text-[var(--foreground)] truncate">${escapeHtml(name)}</span>
      </div>`,
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>AI-Forum Goal 1 인포그래픽 보고서</title>
  <script src="https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js"></script>
</head>
<body class="bg-[var(--background)] text-[var(--foreground)] antialiased p-6">
  <main class="mx-auto max-w-5xl space-y-6">
    <header class="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 flex flex-wrap items-center justify-between gap-4">
      <div class="space-y-1">
        <div class="flex items-center gap-2 text-xs font-mono text-[var(--muted-foreground)]">
          <span>AI-Forum</span>
          <span>·</span>
          <span>${escapeHtml(data.git.branch)}</span>
          <span>·</span>
          <span>${escapeHtml(data.git.range)}</span>
        </div>
        <h1 class="text-2xl font-bold tracking-tight text-[var(--foreground)]">${escapeHtml(data.goal.goalTitle)}</h1>
        <p class="text-xs text-[var(--muted-foreground)]">자동 생성 시각: ${escapeHtml(data.generatedAt)} · scripts/report-infographic.mjs</p>
      </div>
      <div class="rounded-xl px-4 py-2 text-sm font-bold" style="color:${data.checks.length > 0 && !allChecksOk ? "var(--error)" : "var(--success)"};border:1px solid ${data.checks.length > 0 && !allChecksOk ? "var(--error)" : "var(--success)"};">
        ${data.checks.length > 0 ? (allChecksOk ? `ALL PASS (${passedChecks}/${data.checks.length})` : `CHECK FAIL (${passedChecks}/${data.checks.length})`) : "SNAPSHOT READY"}
      </div>
    </header>

    <section class="grid grid-cols-2 md:grid-cols-4 gap-3">
      <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
        <div class="text-xs text-[var(--muted-foreground)]">커밋 수</div>
        <div class="mt-1 text-2xl font-bold tabular-nums">${data.git.commitCount}</div>
        <div class="mt-1 text-xs font-mono tabular-nums" style="color:var(--chart-1);">+${data.git.totalInsertions} / -${data.git.totalDeletions}</div>
      </div>
      <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
        <div class="text-xs text-[var(--muted-foreground)]">JSON Schema (v${escapeHtml(data.schema.version)})</div>
        <div class="mt-1 text-2xl font-bold tabular-nums">${data.schema.totalDefs}</div>
        <div class="mt-1 text-xs text-[var(--muted-foreground)]">Enum ${data.schema.enumCount} · Object ${data.schema.objectCount}</div>
      </div>
      <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
        <div class="text-xs text-[var(--muted-foreground)]">SQLite 영속 테이블</div>
        <div class="mt-1 text-2xl font-bold tabular-nums">${data.sqlite.count}</div>
        <div class="mt-1 text-xs text-[var(--muted-foreground)]">Pure Go · ON DELETE CASCADE</div>
      </div>
      <div class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
        <div class="text-xs text-[var(--muted-foreground)]">검증 게이트 통과</div>
        <div class="mt-1 text-2xl font-bold tabular-nums" style="color:${data.checks.length > 0 && allChecksOk ? "var(--success)" : "var(--foreground)"};">${data.checks.length > 0 ? `${passedChecks}/${data.checks.length}` : "—"}</div>
        <div class="mt-1 text-xs text-[var(--muted-foreground)]">${data.git.totalFiles}개 파일 변경</div>
      </div>
    </section>

    <section class="space-y-3">
      <h2 class="text-sm font-bold text-[var(--foreground)]">마일스톤 진행 현황</h2>
      <div class="grid md:grid-cols-3 gap-3">${milestoneCards}</div>
    </section>

    <section class="grid lg:grid-cols-5 gap-4">
      <div class="lg:col-span-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
        <h2 class="text-sm font-bold text-[var(--foreground)]">DATA-001 헥사고날 아키텍처 흐름</h2>
        ${buildArchitectureSvg(data)}
      </div>
      <div class="lg:col-span-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
        <h2 class="text-sm font-bold text-[var(--foreground)]">레이어별 코드 변경량</h2>
        <div class="space-y-2.5">${layerRows}</div>
      </div>
    </section>

    <section class="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
      <h2 class="text-sm font-bold text-[var(--foreground)]">SQLite 스키마 (${data.sqlite.count} 테이블)</h2>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">${tableCards}</div>
    </section>

    <section class="space-y-3">
      <h2 class="text-sm font-bold text-[var(--foreground)]">커밋 타임라인</h2>
      <div class="space-y-2">${commitRows}</div>
    </section>

    <section class="space-y-3">
      <h2 class="text-sm font-bold text-[var(--foreground)]">자동 검증 게이트 스코어보드</h2>
      <div class="grid sm:grid-cols-2 md:grid-cols-3 gap-2">${checkCards}</div>
    </section>

    <footer class="rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-xs text-[var(--muted-foreground)] flex flex-wrap justify-between gap-2">
      <span>로컬 상태: <strong class="text-[var(--foreground)]">${escapeHtml(data.git.branch)}</strong> (origin/dev 대비 +${data.git.aheadCount} 커밋, 원격 push · PR 미실행)</span>
      <span>재실행: <code>mise run report</code></span>
    </footer>
  </main>
</body>
</html>
`;
}

export function renderStandaloneHtml(data) {
  const passedChecks = data.checks.filter((c) => c.ok).length;
  const allChecksOk = data.checks.length > 0 && passedChecks === data.checks.length;
  const palette = ["#38bdf8", "#34d399", "#a78bfa", "#fbbf24", "#fb7185", "#94a3b8"];

  const milestoneCards = data.goal.milestones
    .map((m, idx) => {
      const pct = m.deliverablesTotal
        ? Math.round((m.deliverablesPresent / m.deliverablesTotal) * 100)
        : 0;
      const color = palette[idx % palette.length];
      return `<article class="card">
        <div class="row-between">
          <div><div class="muted mono">${escapeHtml(m.code)}</div><h3>${escapeHtml(m.title)}</h3></div>
          <span class="pill" style="color:${m.status === "done" ? "#34d399" : "#fbbf24"};border-color:${m.status === "done" ? "#34d399" : "#fbbf24"};">${m.status === "done" ? "완료" : m.status === "in_progress" ? "진행" : "대기"}</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${color};"></div></div>
        <div class="muted mono">${m.deliverablesPresent}/${m.deliverablesTotal} (${pct}%)</div>
      </article>`;
    })
    .join("");

  const layerRows = data.git.layers
    .map((l, idx) => {
      const pct =
        data.git.totalInsertions > 0
          ? Math.max(2, (l.insertions / data.git.totalInsertions) * 100)
          : 0;
      return `<div class="layer-row">
        <div class="row-between"><span>${escapeHtml(l.layer)}</span><span class="muted mono">${l.files}f · +${l.insertions} / -${l.deletions}</span></div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct.toFixed(2)}%;background:${palette[idx % palette.length]};"></div></div>
      </div>`;
    })
    .join("");

  const commitRows = data.git.commits
    .map(
      (c) => `<div class="card row-between">
        <div><strong class="mono accent">${escapeHtml(c.hash)}</strong> ${escapeHtml(c.subject)} <span class="muted mono">(${escapeHtml(c.date)})</span></div>
        <div class="mono"><span class="ok">+${c.insertions}</span> / <span class="err">-${c.deletions}</span></div>
      </div>`,
    )
    .join("");

  const checkCards =
    data.checks.length > 0
      ? data.checks
          .map(
            (c) => `<div class="card row-between">
              <div><strong>${escapeHtml(c.label)}</strong><div class="muted mono">${escapeHtml(c.detail)} (${c.durationMs}ms)</div></div>
              <span class="pill" style="color:${c.ok ? "#34d399" : "#fb7185"};border-color:${c.ok ? "#34d399" : "#fb7185"};">${c.ok ? "PASS" : "FAIL"}</span>
            </div>`,
          )
          .join("")
      : `<div class="card muted">검증 배지는 <code>--verify</code> 옵션 실행 시 표시됩니다.</div>`;

  const tablePills = data.sqlite.tables
    .map((t) => `<span class="table-pill mono">${escapeHtml(t)}</span>`)
    .join("");

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>AI-Forum 인포그래픽 보고서</title>
  <style>
    body { margin:0; padding:24px; font-family:system-ui,-apple-system,sans-serif; background:#0f172a; color:#f1f5f9; }
    main { max-width:980px; margin:0 auto; display:grid; gap:18px; }
    .card { background:#1e293b; border:1px solid #334155; border-radius:12px; padding:14px 16px; }
    .hero { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; }
    .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:12px; }
    .grid-3 { display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); gap:12px; }
    .row-between { display:flex; justify-content:space-between; align-items:center; gap:10px; }
    .muted { color:#94a3b8; font-size:12px; }
    .mono { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; }
    .kpi-num { font-size:26px; font-weight:700; margin:4px 0; }
    .accent { color:#38bdf8; } .ok { color:#34d399; } .err { color:#fb7185; }
    .pill { border:1px solid; border-radius:999px; padding:3px 10px; font-size:12px; font-weight:700; }
    .bar-track { height:8px; background:#0f172a; border-radius:999px; overflow:hidden; margin:8px 0 4px; }
    .bar-fill { height:100%; border-radius:999px; }
    .layer-row { margin-bottom:10px; font-size:13px; }
    .tables { display:flex; flex-wrap:wrap; gap:8px; }
    .table-pill { background:#0f172a; border:1px solid #334155; border-radius:8px; padding:6px 10px; font-size:12px; }
    h1 { margin:4px 0; font-size:22px; } h2 { margin:0 0 8px; font-size:14px; color:#cbd5e1; } h3 { margin:2px 0 0; font-size:15px; }
    @media (prefers-color-scheme: light) {
      body { background:#f8fafc; color:#0f172a; }
      .card { background:#ffffff; border-color:#cbd5e1; }
      .bar-track, .table-pill { background:#f1f5f9; border-color:#cbd5e1; }
      .muted { color:#475569; } h2 { color:#334155; }
    }
  </style>
</head>
<body>
  <main>
    <section class="card hero">
      <div>
        <div class="muted mono">AI-Forum · ${escapeHtml(data.git.branch)} · ${escapeHtml(data.git.range)}</div>
        <h1>${escapeHtml(data.goal.goalTitle)}</h1>
        <div class="muted">생성 시각: ${escapeHtml(data.generatedAt)}</div>
      </div>
      <span class="pill" style="color:${data.checks.length > 0 && !allChecksOk ? "#fb7185" : "#34d399"};border-color:${data.checks.length > 0 && !allChecksOk ? "#fb7185" : "#34d399"};">
        ${data.checks.length > 0 ? (allChecksOk ? `ALL PASS ${passedChecks}/${data.checks.length}` : `FAIL ${passedChecks}/${data.checks.length}`) : "SNAPSHOT"}
      </span>
    </section>
    <section class="kpis">
      <div class="card"><div class="muted">커밋</div><div class="kpi-num">${data.git.commitCount}</div><div class="mono accent">+${data.git.totalInsertions} / -${data.git.totalDeletions}</div></div>
      <div class="card"><div class="muted">JSON Schema v${escapeHtml(data.schema.version)}</div><div class="kpi-num">${data.schema.totalDefs}</div><div class="muted">Enum ${data.schema.enumCount} · Object ${data.schema.objectCount}</div></div>
      <div class="card"><div class="muted">SQLite 테이블</div><div class="kpi-num">${data.sqlite.count}</div><div class="muted">Pure Go · CGO 불필요</div></div>
      <div class="card"><div class="muted">검증 게이트</div><div class="kpi-num">${data.checks.length > 0 ? `${passedChecks}/${data.checks.length}` : "—"}</div><div class="muted">${data.git.totalFiles}개 파일 변경</div></div>
    </section>
    <section><h2>마일스톤 진행 현황</h2><div class="grid-3">${milestoneCards}</div></section>
    <section class="card"><h2>레이어별 코드 변경량</h2>${layerRows}</section>
    <section class="card"><h2>SQLite 테이블 (${data.sqlite.count})</h2><div class="tables">${tablePills}</div></section>
    <section><h2>커밋 타임라인</h2><div style="display:grid;gap:8px;">${commitRows}</div></section>
    <section><h2>검증 게이트</h2><div class="grid-3">${checkCards}</div></section>
  </main>
</body>
</html>
`;
}

function parseArgs(argv) {
  const opts = {
    range: "",
    goal: "goal1-foundation",
    mode: "standalone",
    verify: false,
    out: "reports/latest-report.html",
    json: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--range") opts.range = argv[++i] ?? "";
    else if (arg === "--goal") opts.goal = argv[++i] ?? opts.goal;
    else if (arg === "--mode") opts.mode = argv[++i] ?? opts.mode;
    else if (arg === "--out") opts.out = argv[++i] ?? opts.out;
    else if (arg === "--verify") opts.verify = true;
    else if (arg === "--json") opts.json = true;
    else throw new Error(`알 수 없는 옵션: ${arg}`);
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const rootDir = path.resolve(new URL("..", import.meta.url).pathname);
  const data = collectReportData(rootDir, opts);

  if (opts.json) {
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    return;
  }

  let html;
  if (opts.mode === "inline") html = renderInlineHtml(data);
  else if (opts.mode === "artifact") html = renderArtifactHtml(data);
  else if (opts.mode === "standalone") html = renderStandaloneHtml(data);
  else throw new Error(`지원하지 않는 --mode: ${opts.mode} (standalone | inline | artifact)`);

  if (opts.out === "-") {
    process.stdout.write(html);
    return;
  }

  const outPath = path.resolve(rootDir, opts.out);
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, html, "utf8");
  console.log(`인포그래픽 보고서 생성 완료 (${opts.mode}): ${outPath}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
