# Decisions (ADR)

관심사별 아키텍처 결정 기록 (`RULE-ADR`).

## 관심사
- `integration/`: 외부 AI 구독 연동, MCP 인터페이스
- `rendering/`: 2D Pixel 디지털 트윈 렌더링, 모바일 성능, 마이크로 인터랙션
- `orchestration/`: 포럼 의정 절차, 다중 에이전트 스케줄링, 토큰 효율
- `platform/`: 언어·프레임워크 스택, 빌드·배포 및 개발 품질 인프라
- `release/`: 브랜치 전략, 커밋 컨벤션, squash 출시 및 보호 규칙

## 탐색 방법
```bash
# 현재 적용 중인 모든 결정
rg --files decisions | rg -- '--current\.md$'

# 특정 관심사의 현재 결정
rg --files decisions | rg '/orchestration/.*--current\.md$'
```
