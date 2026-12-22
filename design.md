# AI-Forum 디자인 원칙 및 구조 (`design.md`)

- 상태: `active`
- 관련 결정: `ADR-0002`, `ADR-0008`, `ADR-0009`, `ADR-0010`
- 관련 계약: `DATA-001`, `TWIN-001`, `PERF-001`, `FORUM-001`, `FORUM-002`

> 단일 원본(SSoT): 렌더링 수치·좌표·성능 임계값·색상·모션 값은 코드에 두고 본 문서는 구조와 화면 원칙만 유지한다.

## 1. 화면 원칙
- **주요 동작 배치**: 핵심 동작은 무대 바로 아래에 둔다.
- **글자 크기**: 기본 글자는 `12px` 이상을 유지한다 (무대 안 픽셀 글자 예외).
- **터치 영역**: 모바일 터치 대상은 `44px` 이상을 확보한다.
- **개발자 수치 비노출**: 일반 화면에 프레임 시간·품질 티어 등 개발자 수치를 노출하지 않는다.
- **애니메이션 속성**: 위치·크기 애니메이션은 `transform` / `opacity`만 사용한다.

## 2. 현재 모듈 구조
- 무대 어댑터 (`web/src/stage/`):
  - `raster/`, `cast/`, `venues/`, `render/`: Canvas2D 합성기. 장소는 `Venue` 전략 객체(`venues/venue.ts`)이고 `VenueScene`이 그리는 순서를 정한다.
  - `overlay.ts`: DOM 입력·글자 오버레이.
  - `pixelStage.ts`: 무대 공개 창구.
  - `preview.ts`: 장소 미리보기 생성.
- 상태 및 연결:
  - 세션 상태: `web/src/useForumSession.ts`
  - 무대 연결: `web/src/useStage.ts`
  - 스냅샷 병합 규칙: `web/src/sync/snapshot.ts`
- 품질 판정: `web/src/stage/render/perfMonitor.ts` (`FramePerfMonitor`, 화면 주사율 대비 비율 판정)
