import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Fold } from "./Fold";

const meta = {
  title: "부품/펼치기",
  component: Fold,
  args: {
    title: "자세한 설명",
    children: <p className="text-sm text-muted">펼치면 보이는 내용입니다.</p>,
  },
} satisfies Meta<typeof Fold>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {
  name: "눌러서 펼치기",
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.queryByText("펼치면 보이는 내용입니다.")).toBeNull();
    await userEvent.click(canvas.getByText("자세한 설명"));
    await expect(await canvas.findByText("펼치면 보이는 내용입니다.")).toBeVisible();
  },
};
export const Card: Story = { name: "묶음 하나로", args: { card: true } };
