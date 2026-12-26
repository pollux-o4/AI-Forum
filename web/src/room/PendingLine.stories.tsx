import type { Meta, StoryObj } from "@storybook/react-vite";
import { muse } from "../../scenarios/roomViews";
import { PendingLine } from "./PendingLine";

const meta = {
  title: "방/쓰는 중인 AI",
  component: PendingLine,
  args: {
    ai: { ...muse, since: new Date(Date.now() - 18_000).toISOString() },
    doing: "의견을 쓰고 있어요",
  },
} satisfies Meta<typeof PendingLine>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Writing: Story = { name: "의견을 쓰는 중" };
export const Organizing: Story = { name: "추천안 정리 중", args: { doing: "의견을 쓰고 있어요" } };
