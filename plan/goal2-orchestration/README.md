# Goal 2 · 의정 오케스트레이션 및 MCP 연동 (`goal2-orchestration`)

## 목표
폴링 없는 이벤트 기반 4단계 포럼 진행 엔진(`FORUM-001`, `COST-001`)과 사용자 보유 AI 구독을 연결하는 MCP 서버(`ADR-0015`)를 구현한다.

## 마일스톤
- `m1-forum-engine.md`: 4단계 상태 머신, 간섭/Auto Mode 전환, 토큰 최소화 컨텍스트 빌더, WebSocket 스냅샷 허브
- `m2-mcp-bridge.md`: Go MCP 서버(Streamable HTTP + stdio), 로컬 Mock 시뮬레이터, 운영 절차(`OPS-002`)

## 완료 기준
- `forum_001`, `cost_001` 테스트가 통과하며 발표·토의 중 폴링 호출이 `0회`다.
- 외부 MCP 클라이언트와 로컬 Mock 드라이버 모두 4단계 포럼을 완주할 수 있다.
