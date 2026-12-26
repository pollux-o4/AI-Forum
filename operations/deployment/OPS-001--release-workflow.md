# OPS-001 · 커밋·출시·브랜치 동기화 운영 절차

관련 결정: `ADR-0005`, `ADR-0006`, `ADR-0013`, `ADR-0031`

## 선행 조건
- 로컬에서 `mise run setup`을 실행해 `lefthook`(`commit-msg`, `pre-commit`, `pre-push`)이 활성화되어 있다.
- 작업은 `dev` 또는 단기 브랜치에서 진행하며 `main`에 직접 푸시하지 않는다.

## 실행 절차
1. **만들고 써 보기 (`dev`)**
   - `mise run deploy:dev`로 지금 폴더의 코드를 개발용 서버에 올려(약 13초) 휴대폰과 외부 AI로 써 본다. 커밋하지 않아도 되고, 고칠 때마다 되풀이한다(`OPS-007`).
   - 데이터 형식을 바꿨으면 `mise run deploy:dev:data`로 안정판 데이터의 사본에서 먼저 돌려 본다.
2. **저장하기 (`dev`)**
   - 제목: `type(scope): 명사형 한국어 설명` (서술어 종결 금지)
   - `feat`·`fix`·`perf` 커밋은 본문 끝에 `Closes: #N`, `Refs: #N`, `Issue: none` 중 하나를 기재한다.
   - 푸시하면 `pre-push`가 `mise run verify`(약 30초)로 전부 검사한다. GitHub에서는 아무것도 돌지 않는다.
3. **출시 준비 (`dev → main` PR)**
   - `dev`에서 루트 `VERSION`을 새 버전으로 올리고 커밋·푸시한다.
   - `dev → main` PR을 만들면 GitHub이 전체 검사와 `출시 버전 확인`을 돌린다. PR이 열린 동안의 `dev` 푸시도 다시 검사하므로, 고칠 것이 남았으면 PR을 만들기 전에 끝낸다.
   - PR 제목·본문과 squash 병합 제목(`release: AI-Forum <버전>`)·본문(명사형 변경 요약)을 사용자 승인 후 확정한다.
4. **출시 실행 및 동기화**
   - 관리자가 `dev → main` PR을 **Squash and merge**한다.
   - `release.yml`이 초안 Release 생성 → `ci-gate` 검증 → 바이너리 빌드·첨부 → 공개(태그 생성) → `Closes: #N` 이슈 자동 해소를 수행한다.
   - 출시 완료 후 `main`을 `dev`에 병합해 계보를 동기화한다:
     ```bash
     git checkout dev && git pull --ff-only origin dev
     git fetch origin main
     git merge --no-ff origin/main -m "chore(release): main 출시 이력 dev 동기화"
     git push origin dev
     ```

## 성공 확인
- GitHub Releases에 `v<버전>` 공개 릴리스와 빌드 산출물이 게시되고, 2분 안에 내 PC의 안정판이 바뀐다(`OPS-007`).
- 이번 출시 커밋의 `Closes: #N` 이슈가 출시 버전 안내 코멘트와 함께 닫힌다.

## 실패 대응
- **시간 초과**: 모든 CI 작업은 5분에 끊기고 그 뒤의 게시는 하지 않는다(`scripts/workflows.test.mjs`). 끝나지 않는 Go 시험은 2분에 멈춘 자리를 남긴다. 상한을 늘리지 말고 느려진 원인을 고친다.
- **일시 장애·플레이키 실패**: 새 병합 없이 `gh run rerun --failed`로 실패 작업만 재실행한다.
- **코드 수정 필요**: 같은 버전을 재병합하지 않고 `dev`에서 `VERSION`의 패치 버전을 올려 새 출시 PR로 진행한다.
- **브라우저 테스트 실패**: `web/test-results`(CI는 `e2e-report` 산출물)의 trace를 `pnpm --dir web exec playwright show-trace <trace.zip>`으로 연다. 재시도로 덮지 않고 원인을 고친다.
- **보안 점검 실패(`Security`)**: `mise run check:security`로 재현하고, Go 표준 라이브러리는 `mise.toml`·`go.mod`의 Go 버전을, 나머지는 해당 의존성을 올린다.
- **계보 불일치**: `main` 재생성 등으로 조상이 다르면 `git merge -s ours --allow-unrelated-histories origin/main`으로 코드 변경 없이 연결한다.
