# M2 · MCP 연동 계층 및 로컬 시뮬레이터

- 목표: `goal2-orchestration`
- 관련 결정: `ADR-0001`
- 관련 계약: `DATA-001`, `COST-001`

## 작업 범위
1. `internal/adapters/mcp` Go MCP Inbound/Outbound 어댑터 구현:
   - 웹 UI 동시 실행용 **Streamable HTTP** 기본 지원 + **stdio** 전송 지원.
   - 노출 도구/리소스: `join_forum`, `get_stage_context`, `submit_speech`, `submit_issue_summary`, `list_qa_board`, `answer_qa_item`.
   - 사용자 보유 AI 구독의 속도 제한(rate limit) 감지 및 우아한 백오프/전환 처리.
2. `internal/adapters/mock` 로컬 Mock Forum Driver 어댑터 구현:
   - 외부 LLM 호출 없이 4단계 의정·패널 공방·청중 질문/upvote 흐름을 현실적으로 재생.
   - UI 개발, 마이크로 인터랙션 튜닝, 120 FPS 부하 테스트의 결정적 입력원으로 활용.
3. `operations/integration/OPS-001--mcp-setup.md` 작성:
   - 로컬 MCP 클라이언트(Claude Desktop / Codex / Antigravity 등) 연결 선행 조건·절차·성공 확인·실패 대응 기록 (`RULE-OPS`).

## 완료 기준
- MCP 도구 호출 통합 테스트가 통과한다.
- Mock 드라이버로 외부 API 비용 없이 4단계 전체 세션이 WebSocket을 통해 완주된다.
