# ADR-0004 · Go + Vite(React/PixiJS/Motion) + SQLite 스택 및 개발 인프라

- 상태: `current`
- 관심사: `platform`
- 관련 결정: `ADR-0001`, `ADR-0002`, `ADR-0003`
- 관련 계약: `FORUM-001`, `TWIN-001`, `DATA-001`, `PERF-001`

## 맥락
빠른 개발 속도, 폴링 없는 다중 에이전트 이벤트 오케스트레이션, 단일 바이너리 로컬 배포, 그리고 모바일 120 FPS 2D Pixel 디지털 트윈과 정교한 오버레이 UI를 동시에 만족하는 기술 스택과 품질 가드레일이 필요하다.

## 대안
1. TypeScript 풀스택 모노레포 (Node.js + Hono + Vite)
2. Rust 백엔드 + Vite 프론트엔드
3. **Go 백엔드(SQLite·MCP·`go:embed`) + Vite(React 19·PixiJS v8·Motion·Tailwind v4) + 정적 품질 게이트**

## 선택
대안 3을 선택한다.

- **백엔드**: Go (`net/http`, WebSocket, MCP SDK, Pure Go SQLite `modernc.org/sqlite`), `go:embed`로 프론트엔드 번들 내장 및 SPA fallback 제공.
- **프론트엔드**: Vite + React 19 + TypeScript + Tailwind CSS v4 + PixiJS v8(2D Pixel 무대) + Motion + Base UI(오버레이 HUD·Q&A 보드·마이크로 인터랙션).
- **도구·품질 가드레일**:
  - 런타임 고정 및 태스크 실행: `mise` (`go`, `node`, `pnpm`, `lefthook`, `gitleaks`)
  - 포맷·린트: `Biome` (TS/JS/JSON/CSS), `gofmt` / `go vet` (Go)
  - 데드코드·미사용 의존성 차단: `Knip`
  - 아키텍처 계층 경계 강제: `dependency-cruiser` (예: `stage/`가 React UI 계층을 역참조하지 못하도록 차단)
  - 커밋 전 자동 검증: `lefthook` + `gitleaks`

## 이유
- Go는 Rust 대비 개발 속도가 빠르면서도 고루틴·채널로 무폴링 이벤트 상태 머신 구현이 직관적이고, `go:embed` 단일 바이너리 배포로 로컬 MCP 실행 장벽을 낮춘다.
- 무대(PixiJS v8)와 오버레이 UI(React + Motion + Tailwind v4)를 분리하면 120 FPS 성능과 까다로운 화면 완성도를 동시에 확보할 수 있다.
- 초기부터 Biome·Knip·dependency-cruiser·lefthook을 걸어두면 멀티에이전트/빠른 반복 개발 중 구조 드리프트와 순환 의존성을 초기에 차단한다.

## 결과
- Go ↔ TS 간 계약(`DATA-001`)은 `schemas/`의 JSON Schema를 기준으로 동기화한다.
- 프론트엔드 SPA 새로고침(404), 상태 유지(WebSocket 스냅샷), HMR WebGL 누수(PixiJS cleanup 브리지) 방어선을 초기 스캐폴딩부터 포함한다.
