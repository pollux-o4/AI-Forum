# M1 · 개발 인프라 및 정적 품질 가드레일

- 목표: `goal1-foundation`
- 관련 결정: `ADR-0004`, `ADR-0005`, `ADR-0006`
- 관련 운영: `OPS-001`

## 작업 범위
1. `decisions/platform/ADR-0004--go-vite-pixi-stack--current.md` 및 `decisions/release/ADR-0005`, `ADR-0006` 기록.
2. `mise.toml`: 도구 버전 고정(`go`, `node`, `pnpm`, `lefthook`, `gitleaks`, `actionlint`) 및 통합 태스크(`setup`, `dev`, `build`, `check`, `test`, `verify`) 정의.
3. 프론트엔드 품질 도구 (`web/`):
   - `Biome`: TS/JS/JSON/CSS 포맷 및 린트.
   - `Knip`: 미사용 파일·export·의존성 탐지.
   - `dependency-cruiser`: 순환 의존성 금지 및 `stage/` ↔ `hud/`/`qa/` 계층 경계 강제.
4. 커밋·출시·브랜치 보호 가드레일:
   - `VERSION`(SSoT), `scripts/commit-policy.mjs`, `scripts/release-*.mjs`, `scripts/close-released-issues.mjs`.
   - `lefthook.yml`(`commit-msg`, `pre-commit`, `pre-push` = `mise run verify`), `.editorconfig`, `.gitignore`.
   - `.github/workflows/{ci,release-pr,release}.yml` 및 GitHub `dev`/`main` ruleset·squash 전용 병합 설정.

## 완료 기준
- `mise run verify` 실행 시 커밋 정책·Go·Web·Workflows·테스트가 모두 통과한다.
- GitHub 저장소의 `dev`·`main` ruleset과 병합 정책이 `ADR-0006`과 일치한다.
