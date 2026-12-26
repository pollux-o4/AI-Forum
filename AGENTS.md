# AGENTS.md

AI-Forum 프로젝트의 에이전트 작업 지침과 탐색 진입점.
공통 규칙은 전역 `init-rules`의 RULE ID(`RULE-CORE`, `RULE-ADR`, `RULE-SPEC`, `RULE-TEST`, `RULE-OPS`)를 따른다.

## 작업 원칙
- 원본(SSoT): 구현 값은 코드·심볼, 계약은 `specs/`, 선택 이유는 `decisions/`에 둔다 (`RULE-CORE`).
- 파일 하나는 질문·책임·작업 하나를 맡고, 각 계층의 주요 묶음은 3~5개를 유지한다.
- 의미가 바뀌는 결정은 새 ADR을 작성하고 기존 ADR을 `--stale.md`로 변경하는 작업을 같은 변경 단위로 처리한다 (`RULE-ADR`).
- 명세 변경 시 대응 테스트 ID와 미검증 범위를 함께 확인한다 (`RULE-TEST`).
- 테스트 ID 정규화: 명세 ID의 하이픈을 소문자 언더스코어로 치환한다 (예: `FORUM-001` → `forum_001`).
- 실제 확인: 화면이나 AI 연결을 바꿨으면 `mise run deploy:dev`로 개발용 서버에 올려 써 본다. GitHub 검사는 출시 PR에서만 돈다 (`OPS-001`, `ADR-0031`).
- PR·병합 승인: PR 제목·본문과 병합(squash) 제목·메시지는 사용자 승인 후 사용한다. 일반 커밋 메시지는 `scripts/commit-policy.mjs` 규칙에 따라 승인 없이 작성한다.

## 관심사별 탐색 키
- 아키텍처 (C1~C3): `architecture/`
  - 맥락(C1): `01-context.md`
  - 실행·저장 단위(C2): `02-containers.md`
  - 모듈·헥사고날 경계(C3): `03-hexagonal-boundaries.md`
- 계약 명세: `specs/`
  - 동작: `specs/behavior/` (`FORUM-*`, `TWIN-*`)
  - 데이터: `specs/data/` (`DATA-*`)
  - 품질: `specs/quality/` (`PERF-*`, `COST-*`)
- 결정 기록: `decisions/`
  - 관심사: `orchestration/`, `integration/`, `rendering/`, `platform/`, `release/`
  - 현재 적용 결정 검색: `rg --files decisions | rg -- '--current\.md$'`
- 실행 계획: `plan/`
  - 구조: `plan/goal{num}-{관심사}/m{num}-{관심사}.md`
- 에이전트 스킬: `.agents/skills/` (원본), `.claude/skills/` (심볼릭 링크)
  - 픽셀 아트 제작·검수: `pixelcore`
- 화면 부품과 상황: Storybook (`OPS-003`, `ADR-0014`)
  - 부품 스토리: 부품 곁의 `*.stories.tsx`
  - "A에서 C를 하면 어떤 화면인가": `web/scenarios/`
- 운영 절차: `operations/` (`OPS-*`, `RULE-OPS`)

## 탐색 방법
- 경로 우선 탐색 후 고정 ID 토큰 전체 일치로 검색한다 (`rg -w FORUM-001`).
- 이 문서에는 현재 파일 목록이나 심볼 목록을 나열하지 않는다.
