# C2 · 실행 및 저장 단위 (Containers)

관련 결정: `ADR-0007`, `ADR-0008`, `ADR-0010`, `ADR-0021`

AI-Forum은 **단일 Go 바이너리 모듈러 모놀리스**(`ADR-0007`)로 실행되며, 로컬 PC 실행과 경량 원격 릴레이 배포를 동일한 바이너리로 지원한다.

```mermaid
flowchart LR
  User["사용자 (모바일 · 데스크톱 브라우저 / PWA)"]
  MCPClient["사용자의 AI (MCP 클라이언트)"]
  Models["모델 제공자 API"]
  Pay["Paddle"]
  Id["Supabase Auth (선택)"]

  subgraph Binary["aiforum 단일 Go 바이너리 (Modular Monolith)"]
    WebUI["Embedded Web SPA (Vite · React · Canvas2D)"]
    HTTP["HTTP / WS Adapter (/api, /ws, /seat, SPA)"]
    MCP["MCP Adapter (/mcp, /mcp/room, stdio)"]
    App["App Core (오케스트레이터 · 빠른 분석 · 손님 자리 · 방 · 계정)"]
    Out["LLM · Billing · Identity Adapter"]
    Store["SQLite Adapter (modernc.org/sqlite)"]
  end

  User -- "HTTP / WebSocket" --> HTTP
  HTTP -- "go:embed 정적 서빙" --> WebUI
  HTTP --> App
  MCPClient -- "Streamable HTTP / stdio" --> MCP
  MCP --> App
  App --> Store
  App --> Out
  Out -- "HTTPS" --> Models
  Out -- "HTTPS" --> Pay
  Out -- "HTTPS" --> Id
  Pay -- "서명된 알림" --> HTTP
```

## 주요 컨테이너 (4개 묶음)

1. **App Core (`internal/domain`, `internal/app`)**
   - 책임: 4단계 의정 상태 머신(`FORUM-001`), 사용자 간섭 vs Auto Mode 제어, 폴링 없는 이벤트 스케줄링, `IssueSummary` 기반 토큰 최소화(`COST-001`), 청중 Q&A 보드 우선순위화(`FORUM-002`), 빠른 분석(`FORUM-004`), 손님 자리(`FORUM-005`), 이용량(`FORUM-006`), 개인 AI의 방(`FORUM-007`, `FORUM-008`).
   - 관련 결정: `ADR-0003`, `ADR-0008`

2. **Inbound / Outbound Adapters (`internal/adapters/*`)**
   - 책임: HTTP/WS/SPA 어댑터(`adapters/http`), MCP 연동 어댑터(`adapters/mcp`), 모델 제공자(`adapters/llm`), 결제(`adapters/billing`), 로그인(`adapters/identity`), 예시 대본(`adapters/mock`), Pure Go SQLite 영속 어댑터(`adapters/sqlite`).
   - 관련 결정: `ADR-0007`, `ADR-0008`, `ADR-0015`, `ADR-0016`

3. **2D Pixel Digital Twin Client (`web/`, `internal/webui`)**
   - 책임: 모바일·데스크톱 환경에서 Canvas2D + DOM 오버레이 기반 2D Pixel 무대를 렌더링(`PERF-001`)하고, React + CSS 전환 + 브라우저 기본 `dialog`로 의정 HUD·캐릭터 반응·Q&A 보드를 제공(`TWIN-001`, `FORUM-002`). `go:embed`로 단일 바이너리에 내장.
   - 관련 결정: `ADR-0002`, `ADR-0010`

4. **Session & Board SQLite Store (로컬 파일 DB)**
   - 책임: 포럼 의정 이벤트, `IssueSummary`, 청중 Q&A 보드 및 upvote 상태를 영속화하고 새로고침·재연결 스냅샷 복원을 지원(`DATA-001`).
