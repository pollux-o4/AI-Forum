// 인라인 Generative UI HTML 템플릿 렌더러.
import { calcPct, chartColorVar, escapeHtml, milestoneBadge } from "./metrics.mjs";
import { buildArchitectureSvg, buildLayerBar, summarizeChecks } from "./render-shared.mjs";

export function renderInlineHtml(data) {
  const { passedChecks, allChecksOk } = summarizeChecks(data.checks);
  const checkValue = data.checks.length > 0 ? `${passedChecks}/${data.checks.length}` : "미실행";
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
          <div class="h-full rounded-full" style="width:${calcPct(m.deliverablesPresent, m.deliverablesTotal)}%;background:${chartColorVar(idx)};"></div>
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
