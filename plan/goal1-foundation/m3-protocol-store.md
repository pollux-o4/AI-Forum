# M3 · 계약 스키마 및 SQLite 저장소

- 목표: `goal1-foundation`
- 관련 계약: `DATA-001`, `COST-001`
- 검증 대상: `data_001`

## 작업 범위
1. `schemas/forum-protocol.json` 정의: `ForumSession`, `StageEvent`, `IssueSummary`, `QaBoardItem`, `McpAgentBridge` 구조 및 버전 필드 명시.
2. `internal/domain`: 순수 도메인 모델·검증기·저장소/에이전트 Port 인터페이스 정의 및 `web/src/protocol/` TS 타입 동기화.
3. `internal/adapters/sqlite`: `modernc.org/sqlite` (Pure Go, CGO 불필요) 기반 마이그레이션 및 영속 어댑터 구현:
   - `sessions`, `stage_events`, `issue_summaries`, `qa_items`, `qa_comments`, `qa_upvotes`
   - 세션 재연결/새로고침 복원용 스냅샷 조회 쿼리 제공.

## 완료 기준
- `data_001` 테스트에서 모든 핵심 모델의 직렬화/역직렬화 왕복과 잘못된 단계 전이·누락 필드·음수 upvote 차단이 통과한다.
- 외부 DB 설치 없이 로컬 SQLite 파일로 세션·쟁점·Q&A 보드가 영속화된다.
