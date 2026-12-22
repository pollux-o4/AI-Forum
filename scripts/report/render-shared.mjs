// HTML 템플릿 공유 조각 (레이어 막대·아키텍처 SVG·상태 요약).
import { chartColorVar, escapeHtml } from "./metrics.mjs";

export function summarizeChecks(checks) {
  const passedChecks = checks.filter((c) => c.ok).length;
  const allChecksOk = checks.length > 0 && passedChecks === checks.length;
  return { passedChecks, allChecksOk };
}

export function buildLayerBar(layers, totalInsertions) {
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

export function buildArchitectureSvg(data) {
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
