# DATA-001 · 포럼 의정 · 블루프린트 · 보드 · 무대 · 회의록 계약

관련 결정: `ADR-0015`, `ADR-0003`, `ADR-0008`, `ADR-0009`

> 변경 근거 (`ADR-0009`): 확장형 `ForumBlueprint`, `Perspective`, 단계 산출물(`DiscussionFrame`, `Evidence`, `Issue`), 의미 행위(`SpeechAct`), `Intervention`, `StageChoreography`, `ForumProceedings` 계약 추가.

## 범위
포럼 도메인 코어(`internal/domain`), 영속 어댑터(`internal/adapters/sqlite`), MCP 어댑터(`internal/adapters/mcp`), HTTP/WS 어댑터(`internal/adapters/http`), 2D 디지털 트윈 클라이언트(`web/src/protocol`) 간에 교환되는 핵심 데이터 구조의 의미·검증·호환성 규칙을 정의한다.

## 사전 조건
- 모든 포럼 이벤트, 산출물, 보드 항목은 고유 ID, 스키마 버전(`schema_version`), 타임스탬프를 가진다.

## 입력
- 블루프린트·참여자 구성, 단계별 산출물, 에이전트 발언(`SpeechAct`), 사용자 `Intervention`, Q&A 보드 항목·경험/대안·upvote.

## 기대 동작
- **의미**
  - `ForumBlueprint`: 블루프린트 ID, 이름, 순서가 정의된 `PhaseSpec` 목록(단계 종류, 병렬/순차 실행 모드, 필수 산출물 키, 동적 삽입 허용 여부). 기본값은 표준 4단계 `standard-forum`.
  - `Participant` & `Perspective`: 참여자 ID, 이름, 역할(`keynote_speaker` | `presenter` | `guest_panelist` | `moderator` | `audience`), 사고 관점(`domain`, `lens`, `stance`, `provocation_level`).
  - `ForumSession`: 세션 ID, 주제, 적용 블루프린트, 현재 단계 인덱스/종류, 진행 모드(`manual_intervention` | `auto_mode`), 참여자 목록, `DiscussionFrame`, `ForumProceedings`.
  - `DiscussionFrame`: 개회-기조연설 필수 산출물(`framed_by`: `user` | `moderator_ai` | `keynote_speaker`, 핵심 질문, 범위/제약, 발표 세부 트랙, 핵심 긴장 축).
  - `PresentationArtifact` & `IssueSummary`: 발표 필수 산출물(세부 주제, **일방 발표 구간 `monologue`**, **핵심 데이터·쟁점 제시 구간 `evidence[]` + `issues[]`**, 압축 요약 — 패널·Q&A의 최소 컨텍스트로 재사용, `COST-001`).
  - `ReusableTurnState`: 전문가 AI별 재사용 턴 상태(`participant_id`, `turn_thread_id`, `turn_count`, `memory_digest`, `active_claims[]`) — 발표→패널→Q&A 전역에서 동일 전문가의 턴/맥락을 저비용 재사용.
  - `StageEvent`: 의정·발언 이벤트(발언자 ID, `SpeechAct`: `frame` | `present` | `claim` | `rebuttal` | `evidence` | `question` | `synthesis` | `concession` | `answer`, 대상 캐릭터/쟁점 ID, 본문, 요약, 무대 연출 힌트 `StageChoreography`, 캐릭터 속마음/반응 힌트).
  - `Intervention`: 사용자 간섭 명령(종류: `pause` | `resume` | `select_speaker` | `inject_issue` | `summon_guest` | `direct_rebuttal` | `adjust_tone` | `insert_phase` | `advance_phase` | `user_speech`, 대상 ID, 페이로드).
  - `QaBoardItem` & `HigherOrderAnswer`: 질문 본문, 질문 유형(`counter_opinion` | `deeper_question` | `follow_up`), 덧붙인 청중 기여 목록(`kind`: `experience` | `alternative` | `social_convention` | `belief` | `heuristic`), `upvote` 수, 우선순위 점수, 병합 이력, 답변 상태 및 연사의 고차원적 답변(`convention_audit`, `tradeoff_analysis`, `elevated_synthesis`).
  - `ForumProceedings`: 세션 종료 산출물(기조연설 프레임, 발표별 근거·쟁점, 패널 합의·대립 지도, 상위 Q&A 및 청중 대안, 후속 포럼 씨앗 쟁점 ID).
  - `decision`(`ForumProceedings`, 선택)과 `engine`(`ForumSession`, 선택): 트레이드오프 분석은 `DATA-002`를 따른다. `engine`은 발언을 쓰는 쪽이며 `demo`는 예시 대본, `light`·`standard`는 서비스가 부르는 모델 등급이다. 값이 없는 기록은 `demo`로 본다.
- **검증**
  - 필수 식별자 누락, 허용되지 않은 단계 전이(필수 산출물 누락 포함), 단일 관점 패널 구성, 음수 `upvote` 값은 거부한다.
  - 발표 산출물은 토큰 절감을 위해 원문 외에 구조화된 핵심 근거·쟁점 요약 필드를 반드시 포함한다.
- **최신 판별**
  - 서버는 세션을 저장할 때마다 `updated_at`을 반드시 늘리고, 화면은 그보다 오래된 세션 상태를 도착 순서와 관계없이 버린다.
  - 세션 갱신에는 바뀐 항목만 담고, 화면은 가진 상태 위에 덮는다. 갱신이 하나라도 빠질 만큼 밀린 연결은 끊어, 새 스냅샷부터 다시 받게 한다.
- **호환성**
  - `schemas/forum-protocol.json`을 Go와 TypeScript의 단일 스키마 원본으로 유지한다.
  - 하위 호환 가능한 선택 필드 추가를 우선하며, 비호환 변경은 `schema_version`으로 구분한다.

## 실패 복구
- 스키마 검증에 실패한 이벤트·명령은 상태 저장소에 반영하지 않고 오류 원인을 반환한 뒤 재요청 또는 폴백 처리한다.

## 관찰 가능한 완료 기준
- 처음 스냅샷에 갱신을 차례로 덮은 화면의 상태가, 어떤 명령 뒤에도 저장된 상태와 같다(`data_001`).
- 블루프린트·관점·세션·`DiscussionFrame`·`IssueSummary`·`StageEvent`·`Intervention`·`QaBoardItem`·`ForumProceedings`가 직렬화/역직렬화 왕복 후 손실 없이 복원된다.
- 유효하지 않은 단계 전이, 필수 산출물 누락, 단일 관점 편향, 음수 `upvote`가 검증 단계에서 차단된다.
