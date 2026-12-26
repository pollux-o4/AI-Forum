import type { Meta, StoryObj } from "@storybook/react-vite";
import { Markdown } from "./Markdown";

const meta = {
  title: "부품/마크다운",
  component: Markdown,
} satisfies Meta<typeof Markdown>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Itinerary: Story = {
  name: "여행 일정표",
  args: {
    text: `# 제주 2박 3일 일정

가벼운 이동 동선으로 정리한 일정이에요.

| 날짜 | 오전 | 오후 | 저녁 |
| --- | --- | --- | --- |
| 1일차 | 공항 도착 | 애월 해안도로 | 흑돼지 식사 |
| 2일차 | 성산일출봉 | 섭지코지 | 동문시장 |
| 3일차 | 한담 산책로 | 기념품 구매 | 공항 출발 |

> 우천 시 실내 전시관으로 바꿀 수 있어요.
`,
  },
};

export const Checklist: Story = {
  name: "체크리스트",
  args: {
    text: `## 출발 전 확인

- [x] 여권과 신분증 챙기기
- [x] 숙소 예약 확인하기
- [ ] 보조 배터리 충전하기
- [ ] 우비와 편한 신발 넣기

자세한 안내는 [공식 가이드](https://example.com)를 참고하세요.
`,
  },
};
