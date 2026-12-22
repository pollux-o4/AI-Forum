# M2 · PWA 패키징 · 단일 바이너리 빌드 · 통합 검증

- 목표: `goal4-delivery`
- 관련 결정: `ADR-0004`, `ADR-0015`
- 관련 계약: `FORUM-001`, `FORUM-002`, `TWIN-001`, `DATA-001`, `PERF-001`, `COST-001`

## 작업 범위
1. 모바일 PWA 안정화:
   - `vite-plugin-pwa` 매니페스트·아이콘·서비스워커 업데이트 전략 구성.
   - 배포 직후 구버전 청크 요청 오류를 방지하는 `vite:preloadError` 핸들러 검증.
2. 단일 바이너리 통합 빌드:
   - `pnpm --dir web build` 산출물을 Go `go:embed`에 포함해 `go build ./cmd/aiforum` 단일 바이너리 생성.
3. 전체 통합 E2E 검증 및 문서 동기화:
   - Mock 드라이버 및 MCP 클라이언트 연동으로 4단계 전체 완주 E2E 실행.
   - `architecture/03-*-components.md` (C3 관심사별 컴포넌트 문서) 최신화 (`RULE-OPS`).

## 완료 기준
- 단일 바이너리 실행만으로 웹 UI, 새로고침 스냅샷 복원, Q&A 보드, MCP 연동이 모두 동작한다.
- 모든 계약 테스트(`forum_001`, `forum_002`, `twin_001`, `data_001`, `perf_001`, `cost_001`)가 통과한다.
