# C3 · 헥사고날 모듈 경계 및 자동 검증 지도

관련 결정: `ADR-0008`

## 1. Go 내부 의존성 방향 (`cmd/`, `internal/`)

```mermaid
flowchart TD
  Cmd["cmd/aiforum (Composition Root)"]
  HTTP["internal/adapters/http"]
  MCP["internal/adapters/mcp"]
  SQLite["internal/adapters/sqlite"]
  Mock["internal/adapters/mock"]
  WebUI["internal/webui (go:embed leaf)"]
  App["internal/app (Use Cases · Orchestrator)"]
  Domain["internal/domain (Pure Core · Ports · stdlib only)"]

  Cmd --> HTTP
  Cmd --> MCP
  Cmd --> SQLite
  Cmd --> Mock
  Cmd --> WebUI
  Cmd --> App

  HTTP --> App
  HTTP --> Domain
  MCP --> App
  MCP --> Domain
  SQLite --> Domain
  Mock --> Domain
  App --> Domain
```

### Go 불변 경계 규칙 (검증: `internal/arch_test.go`)
- `internal/domain`은 Go 표준 라이브러리 외 어떤 내부·외부 패키지도 import하지 않는다.
- `internal/app`은 Go 표준 라이브러리와 `internal/domain`만 import한다 (`adapters/*`, `webui` 금지).
- `internal/adapters/<name>`은 다른 `internal/adapters/<other>`를 import하지 않는다.
- `internal/webui`는 다른 `internal/*` 패키지를 import하지 않는다.

---

## 2. Web 내부 의존성 방향 (`web/src/`)

```mermaid
flowchart TD
  Root["App.tsx / main.tsx (Composition Root)"]
  Stage["stage/ (PixiJS v8 · 120 FPS)"]
  Sync["sync/ (WS · Snapshot · Preload)"]
  Hud["hud/ (Timeline · Mode · Popover)"]
  Qa["qa/ (Q&A Board · Upvote Spring)"]
  Proto["protocol/ (Pure Types · Rules Leaf)"]

  Root --> Stage
  Root --> Sync
  Root --> Hud
  Root --> Qa

  Stage --> Proto
  Sync --> Proto
  Hud --> Proto
  Qa --> Proto
```

### Web 불변 경계 규칙 (검증: `web/.dependency-cruiser.cjs`, `web/knip.json`)
- `protocol/`은 다른 `src/*` 모듈 및 React·PixiJS·UI 라이브러리를 import하지 않는다.
- `stage/`는 `react`, `react-dom`, `motion`, `@base-ui`, `hud/`, `qa/`, `sync/`를 import하지 않는다.
- `sync/`는 `react`, `pixi.js`, `stage/`, `hud/`, `qa/`를 import하지 않는다.
- `hud/`와 `qa/`는 서로 및 `stage/`, `sync/`, `pixi.js`를 직접 import하지 않는다.

---

## 3. 자동 적합성 게이트 요약 (`mise run verify`)
| 영역 | 검증 도구 / 테스트 | 차단 대상 |
| :--- | :--- | :--- |
| **Go 경계** | `go test -race ./...` (`internal/arch_test.go`) | `domain` 오염, `app` DIP 위반, 어댑터 간 교차 의존, `webui` 오염 |
| **Web 경계** | `pnpm --dir web check:deps` (`dependency-cruiser`) | 순환·고아 모듈, `stage`↔React 오염, 어댑터 간 직접 참조 |
| **Web 데드코드** | `pnpm --dir web check:knip` (`Knip`) | 미사용 파일·export·타입·의존성 |
| **저장소 구조** | `mise run check:structure` (`scripts/check-structure.mjs`) | ADR/Spec ID 중복·명명 위반, 허가되지 않은 최상위 아키텍처 폴더 추가 |
