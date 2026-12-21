# ADR-0005 · dev 작업 이력과 main 출시 이력

- 상태: `current`
- 관심사: `release`
- 실행 절차: `OPS-001`

## 맥락
1인 개발 기반으로 시작해 협업 확장까지 대비한다. 사용자는 깔끔한 출시 이력만 보고, 개발자는 작업 커밋 이력까지 추적할 수 있어야 한다.

## 대안
1. `release-please` 도입 (`main`에서 릴리스 PR 추가 병합 필요, squash 본문을 다시 Conventional Commits로 작성해야 함)
2. `main` 단일 trunk 운영 (사용자에게 작업 커밋이 그대로 노출됨)
3. `release/*` 다중 브랜치 운영 (다중 버전 병행 유지가 필요 없어 과함)
4. **`dev`(작업 이력)와 `main`(출시 이력·기본 브랜치) 이원화 + `dev→main` squash 병합을 곧 출시로 정의**

## 선택
대안 4를 선택한다.

- **상시 브랜치**: `dev`(작업 이력)와 `main`(출시 이력·기본 브랜치) 둘만 상시 유지한다. 기능·실험은 단기 브랜치/워크트리에서 작업해 `dev`에 squash 병합하고 정리한다.
- **출시 커밋**: `dev→main` PR의 squash 병합 하나가 곧 출시다. 제목은 `release: AI-Forum <버전>`, 본문은 사용자에게 보이는 변경을 명사형 종결로 한 줄씩 적는다. 본문이 GitHub Release 노트가 된다.
- **버전 SSoT**: 루트 `VERSION` 파일이 버전 원본이다 (`scripts/release-plan.mjs`). `dev`에서 버전을 올린 뒤 병합하며, 이미 출시된 버전(태그 존재)의 병합·출시는 자동으로 거부한다. hotfix도 패치 버전을 올려 같은 경로로 출시한다.
- **커밋 컨벤션 및 이슈 연결**: `scripts/commit-policy.mjs`를 단일 원본(SSoT)으로 두고 `commit-msg` 훅과 CI(`mise run verify`)가 공유한다.
  - 제목 형식: `type(scope): 명사형 한국어 설명` (서술어 종결 금지)
  - 사용자에게 보이는 변경(`feat`·`fix`·`perf`)은 본문 끝에 `Closes: #N` · `Refs: #N` · `Issue: none` 중 하나를 반드시 기재한다.
  - 출시가 공개된 뒤 이번 출시분 커밋(이전 출시 PR 머리..이번 출시 PR 머리)의 `Closes: #N`으로 이슈를 자동 해소한다 (`scripts/close-released-issues.mjs`).
- **검사 위치 및 출시 자동화**:
  - 로컬 `pre-push`와 CI는 동일한 `mise run verify`를 실행한다.
  - CI는 `dev` 푸시와 `dev` 외 브랜치의 PR에서 돌리고, `dev→main` PR은 `출시 버전 확인`만 실행한다. `dev→main` PR이 열리면 `release-pr.yml`이 `dev` 전체 검사를 트리거한다.
  - `main` 푸시(`release.yml`)는 초안 Release 생성 → `ci-gate`(`scripts/release-ci-gate.mjs`)로 `dev`의 `전체 검사` 통과 확인(미확인 시 CI 재실행) → 릴리스 바이너리 빌드 및 첨부 → 모두 성공해야 공개(태그 생성) → 이슈 자동 해소 순서로 진행한다.
- **동기화 및 실패 복구**:
  - 출시 실패가 일시 장애라면 새 병합 없이 `gh run rerun --failed`로 재실행하고, 코드 수정이 필요하면 패치 버전을 올려 다음 출시로 낸다.
  - 출시 후 `main`을 `dev`에 병합해 계보를 동기화한다. 저장소의 병합 후 자동 브랜치 삭제는 꺼 둔다(`dev` 삭제 방지).

## 이유
- 릴리스 전용 추가 PR 없이 `dev→main` squash 병합 한 번으로 릴리스 노트·태그·바이너리 배포·이슈 종료가 일관되게 연결된다.
- 같은 코드(트리)에 대해 CI를 중복 실행하지 않아 불필요한 지연과 플레이키 실패 노출을 줄인다.

## 결과
- PR 제목·본문과 병합(squash) 제목·메시지는 사용자 승인 후 사용한다 (`AGENTS.md`).
- 브랜치 보호 규칙은 `ADR-0006`에서 GitHub ruleset으로 강제한다.
