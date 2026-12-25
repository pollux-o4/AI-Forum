# M3 · 계약 스키마 및 SQLite 저장소

- 상태: 완료
- 목표: `goal1-foundation`
- 관련 결정: `ADR-0008`, `ADR-0009`
- 관련 계약: `DATA-001`, `COST-001`, `FORUM-003`
- 검증 대상: `data_001`, `forum_003`

## 작업 범위
1. `schemas/forum-protocol.json` 정의: `ForumBlueprint`, `Participant`/`Perspective`, `ForumSession`, `DiscussionFrame`, `PresentationArtifact`/`IssueSummary`, `StageEvent`(`SpeechAct`·`StageChoreography`), `Intervention`, `QaBoardItem`, `ForumProceedings`, `McpAgentBridge` 구조 및 `schema_version` 명시.
2. `internal/domain`: 순수 도메인 모델·검증기(필수 단계 산출물, 관점 다양성 불변식, 음수 upvote 차단)·Port 인터페이스 완성 및 `web/src/protocol/` TS 타입 동기화.
3. `internal/adapters/sqlite`: `modernc.org/sqlite` (Pure Go, CGO 불필요) 기반 마이그레이션 및 영속 어댑터 구현:
   - `sessions`, `participants`, `stage_events`, `discussion_frames`, `issue_summaries`, `qa_items`, `qa_comments`, `qa_upvotes`, `proceedings`
   - 세션 재연결/새로고침 복원용 스냅샷 및 타임라인 리플레이 조회 쿼리 제공.

## 완료 기준
- `data_001` 테스트에서 모든 핵심 모델의 직렬화/역직렬화 왕복과 잘못된 단계 전이·누락 필드·음수 upvote 차단이 통과한다.
- 외부 DB 설치 없이 로컬 SQLite 파일로 세션·쟁점·Q&A 보드가 영속화된다.
