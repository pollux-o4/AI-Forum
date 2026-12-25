# OPS-003: Storybook 운영 절차

- ID: `OPS-003`
- 대상: `web/.storybook/`, `web/scenarios/`, `web/src/**/*.stories.tsx`
- 관련 계약: `ADR-0014`, `TWIN-001`

## 1. 선행 조건
- `mise run setup`

## 2. 실행 절차

### 2.1 둘러보기
`mise run storybook` → `http://localhost:6006`. 왼쪽 목록은 토대 → 부품 → 조합 → 상황 순서다.

### 2.2 새 화면 만들기
1. 필요한 부품이 있는지 `부품`·`조합`에서 찾는다.
2. 없으면 부품과 `*.stories.tsx`를 함께 만들고 기본·비어 있음·쓸 수 없음·긴 글 중 해당하는 상태를 채운다.
3. 스토리에서 완성한 뒤 `App.tsx`에 연결한다.
4. 사용자가 만날 순간을 `상황`에 추가한다.

### 2.3 "A에서 C를 하면?" 추가하기
`web/scenarios/`의 관심사 파일(진행·참여·문제)에 스토리 하나를 쓴다. A는 `args`(`Situation`), C는 `play`, 기대하는 화면은 `expect`다. 이름은 `A → C하면`으로 쓴다.

```tsx
export const Pause: Story = {
  name: "진행 중 → 일시정지하면",
  args: { moment: "opening" },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "일시정지" }));
    await expect(await canvas.findByRole("button", { name: "재개" })).toBeVisible();
  },
};
```

| 만들 상황 | `args` |
| --- | --- |
| 포럼의 특정 순간 | `moment` (`MOMENTS`의 이름) |
| 응답을 기다리는 중 | `waiting: ["stepSession"]` |
| 요청 실패 | `failing: { stepSession: "Failed to fetch" }` |
| 연결 끊김 | `offline: true` |
| 녹화에 없는 극단값 | `adjust` |

### 2.4 데이터 다시 녹화하기
`DATA-001` 계약이나 Go Mock의 문장이 바뀌면 `mise run record:forum`을 실행하고 `recording.json`을 함께 커밋한다.
무대의 모습을 바꾸면 `pnpm --dir web record:venues`로 로비의 장소 그림을 다시 그린다. 어긋나면 `토대/장소 그림` 스토리가 실패한다.

## 3. 성공 확인
- `mise run test:stories`: 모든 스토리가 오류와 접근성 위반 없이 그려지고 `play`가 통과한다. `mise run verify`에 포함된다.

## 4. 실패 대응

| 증상 | 원인 | 대응 절차 |
| --- | --- | --- |
| `스토리가 없는 화면 부품` | 부품 곁에 스토리가 없음 | 2.2의 2번을 따른다. |
| `Cannot read properties of null (reading 'useState')` | 실행 도중 의존성을 다시 묶음 | `web/.storybook/vite.config.ts`의 `optimizeDeps.include`에 로그의 `new dependencies optimized` 항목을 더한다. |
| `toHaveNoViolations` | 접근성 위반 | 규칙을 끄지 않고 부품을 고친다. 스토리의 접근성 탭에서 위치를 확인한다. |
| 상황 스토리만 통과하고 앱에서 실패 | 가짜 연결이 서버와 다름 | 다시 녹화하고, 규칙 차이는 `web/e2e/`에 테스트로 남긴다. |
