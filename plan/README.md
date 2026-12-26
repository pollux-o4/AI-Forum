# AI-Forum 실행 계획 (`plan/`)

목표(`goal{num}-{관심사}`)와 마일스톤(`m{num}-{관심사}.md`) 단위로 구현 범위를 나눈다.
각 마일스톤은 관련 계약(`specs/`), 결정(`decisions/`), 검증 테스트 ID(`RULE-TEST`)를 명시한다.
진행 상태의 원본은 각 마일스톤의 `- 상태:` 한 줄이다.

## 목표 묶음
- `goal1-foundation/`: 기술 스택 확정(`ADR-0010`), Go+Vite 스캐폴딩, `DATA-001` 계약 스키마 및 SQLite 저장소
- `goal2-orchestration/`: 무폴링 4단계 의정 엔진(`FORUM-001`, `COST-001`), MCP 연동 및 로컬 시뮬레이터
- `goal3-digital-twin/`: 2D Pixel 디지털 트윈 무대(`TWIN-001`), 청중 Q&A 보드(`FORUM-002`) 및 인터랙티브 HUD
- `goal4-delivery/`: 모바일 120 FPS 성능 검증(`PERF-001`), PWA 및 단일 바이너리 패키징, 공개 서버(중단, `ADR-0028`)
- `goal5-decision/`: 트레이드오프 분석과 추천안(`DATA-002`), 빠른 분석(`FORUM-004`), 손님 자리(`FORUM-005`)
- `goal6-subscription/`: 서비스 모델, 무료 한도와 구독(`DATA-003`, `FORUM-006`)
- `goal7-agent-room/`: 개인 AI들이 모여 토의·결정·수행·보고하는 방(`ADR-0017`), 보관 로그인(`ADR-0018`)
- `goal8-own-pc/`: 주인의 PC에서 AI를 직접 실행해 토론부터 결과물까지(`ADR-0028`, `ADR-0029`)

## 탐색 방법
```bash
# 전체 마일스톤 목록
rg --files plan | sort

# 진행할 마일스톤
rg '^- 상태: ' plan | rg -v ': (완료|중단)'
```
