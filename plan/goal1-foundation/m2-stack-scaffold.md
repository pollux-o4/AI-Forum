# M2 · 초기 프레임워크 스캐폴딩 (Go + Vite/React/PixiJS)

- 목표: `goal1-foundation`
- 관련 결정: `ADR-0002`, `ADR-0004`, `ADR-0007`, `ADR-0008`
- 관련 계약: `PERF-001`, `TWIN-001`

## 작업 범위
1. Go 헥사고날 백엔드 골격 (`go.mod`, `cmd/aiforum`, `internal/{domain,app,adapters/http,webui}`, `internal/arch_test.go`):
   - `/api/health` 엔드포인트 및 `/api`, `/ws`, `/mcp` 외 경로를 `index.html`로 연결하는 SPA fallback.
   - `go:embed`를 통한 정적 번들 서빙 및 Go import 경계 적합성 테스트.
2. 프론트엔드 골격 (`web/`):
   - Vite + React 19 + TypeScript + Tailwind CSS v4 + PixiJS v8 + Motion + `@base-ui/react`.
   - `src/{stage,hud,qa,sync,protocol}` 관심사별 계층 구조 (`RULE-CORE`).
   - React 생명주기와 PixiJS v8 인스턴스를 안전하게 분리하고 `destroy()`를 보장하는 캔버스 브리지(HMR·StrictMode WebGL 컨텍스트 누수 방지).
   - `vite:preloadError` 리스너로 배포 직후 구버전 청크 로드 실패 방어.

## 완료 기준
- `pnpm --dir web build` 후 `go build ./cmd/aiforum` 단일 바이너리가 성공한다.
- 임의 서브 경로(`/session/demo`) 새로고침 시 404 없이 `index.html`이 반환된다.
- HMR 및 React StrictMode에서 PixiJS 캔버스 중복 생성이 없다.
