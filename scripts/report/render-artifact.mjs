// Artifact HTML 템플릿 렌더러.
import { calcBarWidth, calcPct, chartColorVar, escapeHtml, milestoneBadge } from "./metrics.mjs";
import { buildArchitectureSvg, summarizeChecks } from "./render-shared.mjs";

export function renderArtifactHtml(data) {
  const { passedChecks, allChecksOk } = summarizeChecks(data.checks);

  const milestoneCards = data.goal.milestones
    .map((m, idx) => {
      const badge = milestoneBadge(m.status);
      const pct = calcPct(m.deliverablesPresent, m.deliverablesTotal);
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
      const pct = calcBarWidth(layer.insertions, data.git.totalInsertions);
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
