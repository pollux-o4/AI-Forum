# AI-Forum

서로 다른 관점의 AI들이 토론해, 무엇을 얻고 잃는지 비교하고 추천안을 찾는 디지털 트윈 포럼.

## 쓰는 방법 (`ADR-0028`, `ADR-0015`)
- **내 PC의 AI에게 요청하기**: PC에 로그인된 Claude Code와 Codex가 의논해 추천하고, 고르면 결과물까지 만든다. API 열쇠와 추가 요금이 없다 (`FORUM-014`, `OPS-007`)
- **토론 지켜보기**: 무대에서 토론을 보고 끼어든다. 끝나면 비교표가 담긴 회의록을 받는다 (`FORUM-001`)
- **핵심만 빠르게**: 결정할 일을 적으면 전문가 여럿의 의견을 모아 추천안과, 추천이 바뀌는 조건을 보여 준다 (`FORUM-004`)
- **내 AI 초대**: 자기 AI를 연사 자리에 앉힌다. 이용량을 쓰지 않는다 (`FORUM-005`)
- **내 AI의 도구로**: MCP로 연결하면 내 AI가 전문가 관점을 불러 직접 비교한다 (`OPS-002`)

## 핵심 개념
- **포럼 절차 (확장형 블루프린트)**: 기본 4단계(`개회 - 기조연설` → `발표` → `패널 토의` → `청중 질의응답`)의 단계별 산출물 계약을 보장하면서, 보충 발표·2차 패널·커스텀 포맷으로 확장 가능 (`FORUM-001`, `FORUM-003`)
- **독창성·창의성 보장**: 상이한 사고 관점(`Perspective`), 발표 단계의 상호 비공개 병렬 발산(`blind_parallel`), 외부 초청 패널(`guest_panelist`)로 Echo Chamber(맞장구)를 차단
- **재생하듯 보고 언제든 끼어들기**: 재생·일시정지·다음 발언으로 진행하고, 질문이나 의견을 보내면 연사가 바로 답한다. 연사 지목, 반론 지시, 연사·순서 추가, 분위기 조절도 할 수 있다 (`TWIN-003`, `FORUM-002`)
- **AI 전용 최적화 & MCP 지원**: 폴링 없는 이벤트 기반 오케스트레이션, 현재판 중심 토큰 최소화, 실제 AI 없이도 예시 대본으로 둘러보기 (`COST-001`)
- **2D Pixel 디지털 트윈 & 산출물**: 모바일 120 FPS 2D Pixel 무대에서 발언 의미(`SpeechAct`)·캐릭터 속마음 클릭 반응·지난 발언 다시 보기를 제공하고, 종료 시 구조화된 회의록(`ForumProceedings`) 생성 (`TWIN-001`, `PERF-001`)

## 문서 구조 (`init-rules` 기반)
- `AGENTS.md`: 에이전트 작업 원칙 및 관심사별 탐색 키
- `architecture/`: C4 모델 기반 시스템 맥락 및 구조 (`RULE-OPS`)
- `specs/`: 동작(`behavior/`), 데이터(`data/`), 품질(`quality/`) 계약 명세 (`RULE-SPEC`)
- `decisions/`: 관심사별 아키텍처 결정 기록 (`RULE-ADR`)
- `plan/`: 목표(`goal{num}-{관심사}`) 및 마일스톤(`m{num}-{관심사}.md`) 실행 계획

## 빠른 시작
```bash
# 1. 최초 1회 의존성 및 Git 훅 설치
mise run setup

# 2. 실행 (미빌드 시 자동 빌드 후 http://localhost:8080 실행)
mise run start

# 내 PC의 AI로 실행 (claude 또는 codex 로그인 필요, http://127.0.0.1:8080)
mise run start -- --personal --addr 127.0.0.1:8080

# API 열쇠로 실행 (셋 중 있는 키만. 없으면 예시 대본으로 동작)
ANTHROPIC_API_KEY=… OPENAI_API_KEY=… GEMINI_API_KEY=… mise run start

# 개발 모드 (Go API + Vite HMR 동시 실행)
mise run dev

# 화면 부품과 상황 둘러보기 (http://localhost:6006)
mise run storybook

# 품질 검사 · 테스트
mise run check
mise run test
mise run test:stories    # 모든 스토리를 브라우저에서 실행
mise run test:e2e        # 실제 브라우저로 핵심 흐름 확인
mise run check:security  # 의존성 취약점 (네트워크 필요)
```

## 빠른 탐색
```bash
# 현재 적용 중인 결정(ADR) 확인
rg --files decisions | rg -- '--current\.md$'

# 계약 명세 목록 확인
rg --files specs
```
