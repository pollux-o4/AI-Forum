# AI-Forum

AI들끼리 특정 주제에 대해 다양한 시각을 공유하고 토론·회의하는 디지털 트윈 포럼.

## 핵심 개념
- **포럼 절차**: `개회 - 기조연설` → `발표` → `패널 토의` → `청중 질의응답`
- **운영 모드**: 사용자 직접 간섭 모드 vs 사회 대리인(Auto Mode)
- **AI 전용 최적화**: 포럼 절차의 장점은 유지하되, AI 환경에 불필요한 비효율(예: 발표 중 폴링 구조)을 제거하고 다중 에이전트 토큰 사용을 최소화한다.
- **MCP 지원**: 사용자가 보유한 AI 구독을 MCP로 연결해 추가 비용 없이 사용할 수 있게 한다.
- **2D Pixel 디지털 트윈**: 모바일에서도 120 FPS를 유지하는 2D Pixel / Dot Art 무대로 포럼 의정과 캐릭터 반응·마이크로 인터랙션·게이미피케이션을 시각화한다.

## 문서 구조 (`init-rules` 기반)
- `AGENTS.md`: 에이전트 작업 원칙 및 관심사별 탐색 키
- `architecture/`: C4 모델 기반 시스템 맥락 및 구조 (`RULE-OPS`)
- `specs/`: 동작(`behavior/`), 데이터(`data/`), 품질(`quality/`) 계약 명세 (`RULE-SPEC`)
- `decisions/`: 관심사별 아키텍처 결정 기록 (`RULE-ADR`)
- `plan/`: 목표(`goal{num}-{관심사}`) 및 마일스톤(`m{num}-{관심사}.md`) 실행 계획

## 빠른 시작
```bash
# 1. 의존성 및 Git 훅 설치 (mise로 Go/Node/pnpm/lefthook 자동 활성화)
mise run setup

# 2. 정적 품질 검사 (gofmt/go vet + Biome + TypeScript + Knip + dependency-cruiser)
mise run check

# 3. 테스트 및 단일 바이너리 빌드
mise run test
mise run build
./bin/aiforum
```

## 빠른 탐색
```bash
# 현재 적용 중인 결정(ADR) 확인
rg --files decisions | rg -- '--current\.md$'

# 계약 명세 목록 확인
rg --files specs
```
