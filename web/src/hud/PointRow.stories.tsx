import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import type { Point } from "../protocol/board";
import { PointRow } from "./PointRow";

const names: Record<string, string> = { seo: "서도현", kang: "강태윤" };
const point: Point = {
  id: "cost",
  title: "이직하면 실제 소득이 늘어나는가",
  status: "contested",
  stand: "첫해에는 늘지만 3년 뒤에는 차이가 거의 없습니다.",
  stand_by: "seo",
  evidence: ["https://kosis.kr/statHtml", "사내 연봉 인상률 3년 평균 4.1%"],
  moves: 2,
  seq: 7,
};

const meta = {
  title: "부품/쟁점",
  component: PointRow,
  args: { point, nameOf: (id) => names[id] ?? id },
} satisfies Meta<typeof PointRow>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Contested: Story = { name: "의견 갈림" };
export const Current: Story = {
  name: "지금 논의 중",
  args: { current: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("지금 논의 중")).toBeVisible();
  },
};
export const Settled: Story = { name: "정리됨", args: { point: { ...point, status: "settled" } } };
export const Untouched: Story = {
  name: "아직 논의하지 않음",
  args: { point: { id: "time", title: "옮기기 좋은 시기", status: "open", seq: 2 } },
};
export const Dispute: Story = {
  name: "AI끼리의 반론",
  args: { point: { ...point, raised_by: "kang", against: "seo" } },
};
export const LongWords: Story = {
  name: "띄어쓰기 없는 긴 글",
  args: { point: { ...point, title: "가".repeat(120), stand: "https://example.com/".repeat(12) } },
};
