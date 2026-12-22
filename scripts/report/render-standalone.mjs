// 오프라인 Standalone HTML 템플릿 렌더러.
import { calcBarWidth, calcPct, escapeHtml } from "./metrics.mjs";
import { summarizeChecks } from "./render-shared.mjs";

export function renderStandaloneHtml(data) {
  const { passedChecks, allChecksOk } = summarizeChecks(data.checks);
  const palette = ["#38bdf8", "#34d399", "#a78bfa", "#fbbf24", "#fb7185", "#94a3b8"];

  const milestoneCards = data.goal.milestones
    .map((m, idx) => {
      const pct = calcPct(m.deliverablesPresent, m.deliverablesTotal);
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
      const pct = calcBarWidth(l.insertions, data.git.totalInsertions);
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
