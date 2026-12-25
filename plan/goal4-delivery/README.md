# Goal 4 · 모바일 120 FPS 검증 및 배포 패키징 (`goal4-delivery`)

## 목표
모바일·데스크톱 환경에서 2D Pixel 120 FPS 기준(`PERF-001`)을 실측 검증하고, PWA 업데이트 안전성과 Go 단일 바이너리 배포 패키징 및 C3 문서를 마무리한다.

## 마일스톤
- `m1-perf-120fps.md`: 실제 앱 프레임 타임 계측, 무대 그리기 튜닝, 저사양 자동 폴백 검증 (`perf_001`)
- `m2-pwa-packaging.md`: PWA 캐시·청크 안전 갱신, `go:embed` 단일 바이너리 통합 빌드, E2E 검증 및 C3 문서 반영
- `m3-public-server.md`: 공개 서버의 로그인·모델·방문자 구분 설정과 첫 출시

## 완료 기준
- `perf_001` 실제 앱 측정 기준(120Hz 환경 p95 ≤ 8.33ms, 저사양 폴백)을 충족한다.
- 단일 Go 바이너리 하나로 웹 UI + WebSocket + SQLite + MCP가 모두 동작한다.
