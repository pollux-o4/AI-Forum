import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { EvidenceList } from "./EvidenceList";

const meta = {
  title: "부품/근거 목록",
  component: EvidenceList,
  args: { items: ["https://kosis.kr/statHtml", "사내 연봉 인상률 3년 평균 4.1%"] },
} satisfies Meta<typeof EvidenceList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "주소와 글",
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "kosis.kr" })).toBeVisible();
  },
};
