// 리포트 인포그래픽의 공통 상수, 이스케이프, 레이어 분류 및 계산 헬퍼.
export const LAYER_ORDER = [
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

const LAYER_RULES = [
  { layer: "데이터 계약 (Schema)", prefixes: ["schemas/"] },
  { layer: "Go 도메인 코어", prefixes: ["internal/domain/"] },
  { layer: "Go 오케스트레이션", prefixes: ["internal/app/"] },
  { layer: "SQLite 영속 어댑터", prefixes: ["internal/adapters/sqlite/"] },
  {
    layer: "Mock · MCP 어댑터",
    prefixes: ["internal/adapters/mock/", "internal/adapters/mcp/"],
  },
  { layer: "TS 프로토콜", prefixes: ["web/src/protocol/"] },
  { layer: "2D Pixel 무대 · 동기화", prefixes: ["web/src/stage/", "web/src/sync/"] },
  { layer: "Q&A 보드 · Director HUD", prefixes: ["web/src/qa/", "web/src/hud/"] },
  {
    layer: "앱 셸 · PWA",
    prefixes: ["web/src/App.tsx", "web/src/index.css", "web/public/"],
    exact: ["web/index.html", "web/vite.config.ts", "web/package.json", "web/pnpm-lock.yaml"],
  },
  {
    layer: "HTTP · WebSocket · 배선",
    prefixes: ["cmd/", "internal/adapters/http/"],
    exact: ["go.mod", "go.sum"],
  },
  {
    layer: "자동화 · CI",
    prefixes: ["scripts/", ".github/"],
    exact: ["mise.toml", "lefthook.yml", ".gitignore"],
  },
  {
    layer: "문서 · 명세",
    prefixes: ["plan/", "specs/", "decisions/", "architecture/", "operations/"],
  },
];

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
  for (const rule of LAYER_RULES) {
    if (rule.prefixes?.some((p) => normalized.startsWith(p))) return rule.layer;
    if (rule.exact?.includes(normalized)) return rule.layer;
  }
  return "기타";
}

export function chartColorVar(index) {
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

export function milestoneBadge(status) {
  if (status === "done") return { text: "완료", color: "var(--success)" };
  if (status === "in_progress") return { text: "진행", color: "var(--warning)" };
  return { text: "대기", color: "var(--muted-foreground)" };
}

export function calcPct(part, total) {
  return total ? Math.round((part / total) * 100) : 0;
}

export function calcBarWidth(value, total) {
  return total > 0 ? Math.max(2, (value / total) * 100) : 0;
}
