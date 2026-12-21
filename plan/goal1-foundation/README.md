# Goal 1 · 기반 · 개발 인프라 · 데이터 계약 (`goal1-foundation`)

## 목표
Go(오케스트레이터·MCP·SQLite) + Vite(React 19·PixiJS v8·Motion·Tailwind v4) 개발·배포 기반과 정적 품질 가드레일(`mise`, `pnpm`, `biome`, `knip`, `dependency-cruiser`, `lefthook`)을 확정하고, Go와 TypeScript가 공유하는 `DATA-001` 계약 스키마와 영속 저장소를 구축한다.

## 마일스톤
- `m1-dev-infra.md`: `ADR-0004`, `mise`, `pnpm`, `biome`, `knip`, `dependency-cruiser`, `lefthook` 품질 게이트 세팅
- `m2-stack-scaffold.md`: Go(`go:embed`·SPA fallback) + Vite/React/PixiJS v8/Motion/Tailwind v4 초기 프레임워크 및 HMR 안전장치
- `m3-protocol-store.md`: `DATA-001` JSON Schema 정의 및 Pure Go SQLite 저장소 구현

## 완료 기준
- `mise run check`로 Go·TS 타입·포맷·린트·데드코드·의존성 경계 검사가 모두 통과한다.
- 로컬 개발 및 `go:embed` 빌드에서 서브 경로 새로고침 404와 HMR WebGL 누수가 발생하지 않는다.
- `data_001` 계약 테스트가 통과한다.
