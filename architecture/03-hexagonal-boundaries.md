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
  Out["internal/adapters/{llm,billing,identity}"]
  WebUI["internal/webui (go:embed leaf)"]
  App["internal/app (Use Cases · Orchestrator)"]
  Domain["internal/domain (Pure Core · Ports · stdlib only)"]

  Cmd --> HTTP
  Cmd --> MCP
  Cmd --> SQLite
  Cmd --> Mock
  Cmd --> Out
  Cmd --> WebUI
  Cmd --> App

  HTTP --> App
  HTTP --> Domain
  MCP --> App
  MCP --> Domain
  SQLite --> Domain
  Mock --> App
  Mock --> Domain
  Out --> Domain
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
  Stage["stage/ (Canvas2D + DOM · 120 FPS)"]
  Sync["sync/ (WS · Snapshot · Preload)"]
  Hud["hud/ (Timeline · Mode · Popover)"]
  Qa["qa/ (Q&A Board · Upvote)"]
  Ais["ais/ (내 AI 연결 · 목록)"]
  Room["room/ (개인 AI의 방)"]
  Lobby["lobby/ (첫 화면 · 로그인)"]
  Ui["ui/ (Shared Parts Leaf)"]
  Proto["protocol/ (Pure Types · Rules Leaf)"]

  Root --> Stage
  Root --> Sync
  Root --> Hud
  Root --> Qa
  Root --> Room
  Root --> Lobby

  Stage --> Proto
  Sync --> Proto
  Hud --> Proto
  Root --> Ui
  Hud --> Ui
  Qa --> Ui
  Qa --> Proto
  Room --> Proto
  Room --> Ui
  Room --> Hud
  Room --> Ais
  Lobby --> Ais
  Ais --> Hud
  Ais --> Ui
  Ais --> Proto
  Lobby --> Proto
  Lobby --> Ui
  Lobby --> Hud
```

### Web 불변 경계 규칙 (검증: `web/.dependency-cruiser.cjs`, `web/knip.json`)
- `protocol/`은 다른 `src/*` 모듈 및 React·UI 라이브러리를 import하지 않는다.
- `stage/`는 `react`, `react-dom`, `hud/`, `qa/`, `room/`, `lobby/`, `sync/`를 import하지 않는다.
- `sync/`는 `react`, `stage/`, `hud/`, `qa/`, `room/`, `lobby/`를 import하지 않는다.
- `hud/`와 `qa/`는 서로 및 `room/`, `lobby/`, `stage/`, `sync/`를 직접 import하지 않는다.
- `ais/`는 로비와 방이 함께 쓰는 내 AI 화면이다. `hud/`의 공용 창만 쓰고 `room/`, `lobby/`, `stage/`, `qa/`, `sync/`를 import하지 않는다.
- `room/`과 `lobby/`는 `hud/`의 공용 창과 `ais/`만 쓰고 서로 및 `stage/`, `qa/`, `sync/`를 직접 import하지 않는다.
- `ui/`는 `hud/`·`qa/`·`room/`·`lobby/`·`App.tsx`가 함께 쓰는 화면 부품이며, `protocol/`을 포함한 다른 `src/*` 폴더를 import하지 않는다.

---

## 3. 자동 적합성 게이트 요약 (`mise run verify`)
| 영역 | 검증 도구 / 테스트 | 차단 대상 |
| :--- | :--- | :--- |
| **Go 경계** | `go test -race ./...` (`internal/arch_test.go`) | `domain` 오염, `app` DIP 위반, 어댑터 간 교차 의존, `webui` 오염 |
| **Web 경계** | `pnpm --dir web check:deps` (`dependency-cruiser`) | 순환·고아 모듈, `stage`↔React 오염, 어댑터 간 직접 참조 |
| **Web 데드코드** | `pnpm --dir web check:knip` (`Knip`) | 미사용 파일·export·타입·의존성 |
| **저장소 구조** | `mise run check:structure` (`scripts/check-structure.mjs`) | ADR/Spec ID 중복·명명 위반, 허가되지 않은 최상위 아키텍처 폴더 추가 |

---

## 4. 구현 컴포넌트 매핑 (C3)
| 계층 | 경로 | 책임 |
| :--- | :--- | :--- |
| **Go 도메인** | `internal/domain/` | `ForumBlueprint`, `Perspective`, `DiscussionFrame`, `Board`(현재판), `ReusableTurnState`, `StageEvent`, `Intervention`, `QaBoardItem`(`MergeFrom`), `ForumProceedings`(`ToMarkdown`), `RateLimitError`, `WsMessage`, Port 인터페이스 |
| **Go 유스케이스** | `internal/app/` | 무폴링 `Orchestrator`(4단계 + 병렬 발산 + 동적 단계 + 간섭 + Spin-off), `ContextBudget` 토큰 최소화 빌더, `DefaultChoreographyTranslator`, `Analyst`(빠른 분석), `GuestDesk`(손님 자리), `Accounts`(이용량·보관 로그인), `Rooms`(개인 AI의 방), 말의 출처를 고르는 `EngineDriver` |
| **Go SQLite** | `internal/adapters/sqlite/` | `modernc.org/sqlite` 기반 마이그레이션, 스냅샷 복원, 타임라인 리플레이, 원자적 upvote |
| **Go Mock** | `internal/adapters/mock/` | 한국어 포럼 프리셋 3종, 관점 다양성 라인업 생성기, 대립·반론 `AgentDriver` 시뮬레이터, 예시 청중(`Audience`), 예시 방의 주제별 대본(`room_topics.go`) |
| **Go MCP** | `internal/adapters/mcp/` | JSON-RPC 2.0 Streamable HTTP + stdio 서버, 전문가 도구와 손님 자리 도구 (`OPS-002`) |
| **Go LLM** | `internal/adapters/llm/` | 모델 제공자 3곳의 `Completer`, 실패하면 다음 제공자로 넘김 |
| **Go 결제** | `internal/adapters/billing/` | Paddle 결제창·관리 화면 주소, 서명된 알림 해석 |
| **Go 로그인** | `internal/adapters/identity/` | Supabase로 카카오·Google 확인(PKCE), 사람 식별값과 이메일만 전달 |
| **Go HTTP/WS** | `internal/adapters/http/` | REST API, `coder/websocket` 스냅샷 즉시 푸시 허브, `/mcp` 마운트, SPA fallback |
| **Go 조립/번들** | `cmd/aiforum/`, `internal/webui/` | 단일 바이너리 조립(`-addr`, `-db`, `-pace`, `-free-pool`, `-mcp-stdio`), `go:embed` PWA 서빙 |
| **Web 프로토콜** | `web/src/protocol/` | `schemas/forum-protocol.json` 동기화 타입·순수 검증기·패리티 테스트·WS/성능/Q&A 헬퍼 |
| **Web 무대** | `web/src/stage/` | Canvas2D 합성기(`raster`, `cast`, `venues`, `render`) + DOM 오버레이(`overlay.ts`), 공개 창구(`pixelStage.ts`), `FramePerfMonitor` 3단계 폴백 |
| **Web 동기화** | `web/src/sync/` | `SessionSyncClient`(지수 백오프 재연결·스냅샷 복원), REST API 클라이언트, `vite:preloadError` 가드 |
| **Web Q&A/HUD** | `web/src/qa/`, `web/src/hud/` | 복리 Q&A 보드(5종 기여·순위 이동 표시), 발언과 진행 독·쟁점 요약·발언 기록·진행 설정·연사 정보 창·회의록 |
| **Web 방** | `web/src/room/`, `web/src/RoomApp.tsx` | AI 초대, 요청 카드, 추천안 선택·결과 확인 |
| **Web 로비** | `web/src/lobby/`, `web/src/LobbyApp.tsx`, `web/src/LoginApp.tsx` | 묻기, 하던 것 목록, 지우기, 로그인. 주소와 화면의 짝은 `web/src/screens.ts`가 원본 |
| **Web 공용 부품** | `web/src/ui/` (`styles/`) | 선택 메뉴·구간 버튼·입력 칸·단계 막대·진행 순서·아이콘, 색·재질·움직임 토큰 |
| **Web 스토리** | `web/.storybook/`, `web/scenarios/` | 녹화한 포럼 데이터, 가짜 연결(`fakeForum.ts`), 상황별 화면. 제품 코드는 import하지 않는다 (`ADR-0014`) |
| **Web 셸/PWA** | `web/src/App.tsx`, `web/vite.config.ts` | 데스크톱/모바일 반응형 조립, `/session/:id` URL 동기화, `vite-plugin-pwa`, 창(dialog) 지연 로딩 |
