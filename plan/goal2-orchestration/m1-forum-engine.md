# M1 · 무폴링 포럼 의정 엔진 및 토큰 효율화

- 상태: 완료
- 목표: `goal2-orchestration`
- 관련 결정: `ADR-0003`, `ADR-0009`
- 관련 계약: `FORUM-001`, `FORUM-003`, `COST-001`, `DATA-001`
- 검증 대상: `forum_001`, `forum_003`, `cost_001`

## 작업 범위
1. `internal/app` 의정 오케스트레이터 및 유스케이스 (`internal/domain` Port만 의존):
   - `ForumBlueprint` 기반 단계 진행(기본 4단계 필수 산출물 `DiscussionFrame`·`Evidence`/`Issue` 강제 + 보충 발표·2차 패널 동적 삽입).
   - **병렬 발산/수렴**: 발표 단계 상호 비공개 병렬 생성(`blind_parallel`) → 패널 토의에서 발표자+초청 패널(`guest_panelist`) 교차 반박·수렴(폴링 `0회`).
   - 세션 중단 없는 `manual_intervention` ↔ `auto_mode` 전환 및 풍부한 `Intervention`(쟁점 투하, 초청 패널 즉석 소환, 반론 지시, 논조 조절, 동적 단계 삽입, 직접 발언).
   - 종료 시 `ForumProceedings` 자동 생성 및 미해결 쟁점 기반 후속 포럼(Spin-off) 개시.
   - 에이전트 지연·실패·산출물 누락 시 1회 보완 재시도 및 사용자 건너뛰기/대체 복구 경로.
2. 토큰 최소화 컨텍스트 빌더 (`COST-001`):
   - 발표 단계 산출물에서 구조화된 `IssueSummary`와 `Evidence`만 추출.
   - 패널 토의·Q&A 단계에는 전체 원문 대신 `DiscussionFrame` + `IssueSummary` + 직전 관련 발언만 선별 전달.
   - 발언 길이·턴 상한 및 토큰 예산 임계치 도달 시 요약 마무리 모드 전환.
3. `ChoreographyTranslator` 및 WebSocket 실시간 브로드캐스트 허브:
   - `SpeechAct`·쟁점 열기·캐릭터 속마음을 무대 연출 이벤트로 번역 송출.
   - 클라이언트 최초 접속·새로고침·재연결 시 즉시 최신 `snapshot` 송출.

## 완료 기준
- `forum_001` 테스트에서 4단계 전이, 모드 전환, 실패 복구가 통과한다.
- `cost_001` 테스트에서 1회 완주 시 폴링 호출 `0회`와 요약 기반 컨텍스트 제한이 검증된다.
