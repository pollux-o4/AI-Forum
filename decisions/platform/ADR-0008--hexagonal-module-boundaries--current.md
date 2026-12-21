# ADR-0008 · 모듈별 헥사고날(Ports & Adapters) 내부 구조 및 자동 경계 강제

- 상태: `current`
- 관심사: `platform`
- 관련 결정: `ADR-0004`, `ADR-0007`
- 관련 계약: `DATA-001`, `PERF-001`, `TWIN-001`

## 맥락
모듈러 모놀리스(`ADR-0007`)가 시간이 지나도 부패하지 않고 복리로 유지보수성을 높이려면, 도메인 코어를 외부 기술(HTTP, WebSocket, MCP, SQLite, PixiJS, React)로부터 격리하고 그 경계를 사람이 아닌 자동화 테스트로 강제해야 한다.

## 대안
1. 3계층 Layered (`handler → service → repository`) — 다중 입출력 채널(HTTP/WS/MCP/Mock/SQLite) 교체에 취약
2. 중량 Clean Architecture (전 계층 DTO/Presenter 변환) — Go에서 보일러플레이트 과다
3. **모듈별 헥사고날 (Ports & Adapters) + Go/Web/문서 구조 자동 적합성 검사**

## 선택
대안 3을 선택한다. Go의 작은 암묵적 인터페이스로 의존성 역전(DIP)을 간결하게 구현하고, 프론트엔드도 동일한 어댑터 격리 원칙을 적용한다.

### Go 내부 구조 (`cmd/`, `internal/`)
- `internal/domain/`: 순수 도메인 모델·불변식·Inbound/Outbound Port 인터페이스 (`forum`, `qa`, `agent`). **Go 표준 라이브러리 외 모든 내부·외부 의존 금지.**
- `internal/app/`: 유스케이스·무폴링 4단계 오케스트레이터·토큰 요약 조율. **`internal/domain`과 표준 라이브러리만 의존.** (`adapters/*`, `webui` import 금지)
- `internal/adapters/`: 외부 기술 구현체. 각 어댑터는 `domain`·`app`만 의존하며 **어댑터 간 직접 참조 금지** (독립 교체 보장).
  - Inbound: `adapters/http` (REST·WS·SPA), `adapters/mcp` (MCP Streamable HTTP·stdio)
  - Outbound: `adapters/sqlite` (SQLite 저장소), `adapters/mock` (로컬 시뮬레이터)
- `internal/webui/`: `go:embed` 프론트엔드 번들 리프 (다른 `internal/*` 의존 금지).
- `cmd/aiforum/`: 조립 루트(Composition Root) 전용 — 어댑터를 생성해 `app`에 주입한다.

### Web 내부 구조 (`web/src/`)
- `protocol/`: 순수 계약 타입·도메인 규칙 리프 (`stage`/`sync`/`hud`/`qa` 및 React/PixiJS 의존 금지).
- `sync/`: WebSocket·스냅샷·프리로드 어댑터 (`stage`/`hud`/`qa`/React/PixiJS 의존 금지).
- `stage/`: PixiJS v8 2D Pixel 렌더링 어댑터 (`react`/`react-dom`/`motion`/`@base-ui`/`hud`/`qa`/`sync` 의존 금지 → 120 FPS 틱 완전 격리).
- `hud/`, `qa/`: React + Motion + Base UI 화면 어댑터 (서로 및 `stage`/`sync`/PixiJS 직접 의존 금지).
- `App.tsx`, `main.tsx`: 조립 루트(Composition Root).

### 자동 강제 (복리 유지보수 가드레일 — `mise run verify` 포함)
1. **Go 적합성 테스트 (`internal/arch_test.go`)**: `go/parser`로 전체 Go 소스의 import 그래프를 검사해 `domain` 순수성, `app` DIP, `adapters` 상호 격리, `webui` 리프 규칙 위반 시 즉시 실패.
2. **Web 의존성 검사 (`web/.dependency-cruiser.cjs`) + 데드코드 (`web/knip.json`)**: 순환·고아·어댑터 간 교차 참조·PixiJS↔React 오염 차단.
3. **저장소 구조 검사 (`scripts/check-structure.mjs`)**: ADR/Spec 파일명·ID 유일성, 관심사 묶음 수(3~5개), 허용된 아키텍처 최상위 폴더 외 무단 추가 차단 (`RULE-CORE`, `RULE-ADR`, `RULE-SPEC`).

## 이유
- MCP ↔ Mock 드라이버, SQLite ↔ 원격 DB, 프로시저럴 도트 렌더러 ↔ 스프라이트 시트 교체가 어댑터 1개 변경으로 끝난다.
- 모든 경계가 `pre-push`와 CI(`mise run verify`)에서 자동 검증되므로 빠른 반복 개발과 멀티에이전트 협업 중에도 아키텍처 드리프트가 발생하지 않는다.

## 결과
- 새 어댑터나 최상위 모듈 추가 시 `architecture/03-hexagonal-boundaries.md`, `internal/arch_test.go`, `web/.dependency-cruiser.cjs`, `scripts/check-structure.mjs`를 같은 변경 단위로 갱신한다.
