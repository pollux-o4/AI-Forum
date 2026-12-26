# ADR-0006 · 브랜치 보호 규칙 (GitHub Rulesets)

- 상태: `current`
- 관심사: `release`
- 관련 결정: `ADR-0005`

## 맥락
`ADR-0005`의 `dev`·`main` 출시 흐름을 협업자 참여 후에도 깨지지 않게 유지해야 한다. 보호 규칙 없이는 쓰기 권한자가 두 브랜치에 직접 푸시하거나 일반 머지 커밋을 섞을 수 있다.

## 대안
1. Classic Branch Protection (역할 단위 우회 분리가 불편함)
2. `dev` 직접 푸시 허용 (협업자 변경이 CI 없이 유입됨)
3. `main`에 PR만 요구 (협업자도 출시 병합 가능)
4. **GitHub Rulesets으로 `dev`·`main`을 분리 보호하고, 우회 주체를 저장소 관리자 역할(`RepositoryRole: 5`) 하나로 한정**

## 선택
대안 4를 선택한다.

- **저장소 병합 설정**: `allow_squash_merge = true`, `allow_merge_commit = false`, `allow_rebase_merge = false`, `delete_branch_on_merge = false`.
- **`dev: 작업 이력 보호`**:
  - 삭제·강제 푸시 금지, PR(`squash`) 병합만 허용.
  - 필수 상태 체크: `정적 점검·단위 테스트`, `비밀정보 검사` (E2E 추가 시 ruleset에 동기화).
  - 리뷰 대화 해결 요구, 새 푸시 시 기존 승인 무효화.
  - 관리자 우회: `always` (직접 작업 및 출시 후 `main→dev` 동기화 머지 커밋 경로).
- **`main: 출시 이력 보호`**:
  - 삭제·강제 푸시·직접 갱신(`update`) 금지, PR(`squash`) 병합만 허용.
  - 필수 상태 체크는 두지 않는다 (출시 작업이 PR의 `전체 검사`를 확인하고, 없으면 다시 돌린다, `ADR-0005`).
  - 관리자 우회: `pull_request` (직접 푸시는 관리자도 차단하고, 출시 병합은 관리자만 PR squash로 수행).

## 이유
- 출시 후 `main→dev` 동기화는 merge commit이 필요하므로 저장소 전체는 squash 전용으로 두되 관리자의 `dev` `always` 우회로 동기화 경로를 확보한다.
- `main`은 관리자조차 직접 푸시할 수 없게 막아 의도치 않은 출시·이력 오염을 방지한다.

## 결과
- CI 잡 이름(`정적 점검·단위 테스트`, `비밀정보 검사`)을 변경할 때는 ruleset도 같은 변경 단위로 함께 갱신한다.
- 검증: `gh api repos/pollux-o4/AI-Forum/rules/branches/dev`, `.../branches/main`, `gh api repos/pollux-o4/AI-Forum/rulesets/<id>`의 `current_user_can_bypass`로 확인한다.
