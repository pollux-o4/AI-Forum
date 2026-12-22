# ADR-0010 · Go + Vite(React/Canvas2D+DOM) + SQLite 스택

- 상태: `current`
- 관심사: `platform`
- 대체: `ADR-0004`
- 관련 결정: `ADR-0001`, `ADR-0002`, `ADR-0003`
- 관련 계약: `FORUM-001`, `TWIN-001`, `DATA-001`, `PERF-001`

## 맥락
`ADR-0004`의 PixiJS v8 무대 어댑터는 오프스크린 합성 캔버스 한 장을 텍스처로 다시 올리는 일만 수행해 번들·프레임 오버헤드가 컸다. 또한 `motion`, `@base-ui/react` 의존성도 단순 전환과 모달 요구사항 대비 무거워졌다.

## 대안
1. **Canvas2D 합성기 + DOM 오버레이(채택)**: CSS 전환과 브라우저 기본 `dialog`로 대체한다.
2. PixiJS 유지 후 스프라이트 배칭으로 재작성: 번들 절감이 없고 접근성을 별도로 구현해야 한다.
3. WebGL2 직접 구현(`pixelcore` 엔진): 기존 화풍 재현 비용이 크다.

## 선택
대안 1을 선택한다. 나머지 백엔드·도구 스택(`Go`, Pure Go SQLite, `go:embed`, Vite, React 19, TypeScript, Tailwind CSS v4, Biome, Knip, `dependency-cruiser`, `lefthook`, `gitleaks`)은 `ADR-0004`와 동일하다.

- **프론트엔드 무대·UI**: `Canvas2D` 합성기(`web/src/stage/`) + DOM 오버레이(`overlay.ts`), CSS 전환, 브라우저 기본 `dialog`.
- **제거된 의존성**: `pixi.js`, `motion`, `@base-ui/react`.

## 이유
- 초기 번들 gzip: `316KB → 109KB`
- PWA 사전 저장: `1090KiB → 362KiB`
- 프레임 CPU p50: `2.1~2.6ms → 0.7~1.1ms` (1440px, 60Hz, 헤드리스 크롬, `full` 품질)
- DOM 오버레이로 텍스트 선명도와 접근성·입력 처리를 기본 브라우저 기능으로 단순화한다.

## 결과
- `stage/`는 `react`, `react-dom`, `hud/`, `qa/`, `sync/`와 격리된 Canvas2D 어댑터로 유지한다.
- 무대 구조는 `web/src/stage/{raster,cast,venues,render}`, `overlay.ts`(DOM 입력·글자), `pixelStage.ts`(공개 창구), `preview.ts`로 구성한다.
- `ADR-0004`는 `stale` 상태를 유지하고, 현행 스택 기준은 본 문서(`ADR-0010`)를 따른다.
