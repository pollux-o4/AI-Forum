import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { answer } from "../../scenarios/moments";
import { AnswerView } from "./AnswerView";

const meta = {
  title: "조합/답변",
  component: AnswerView,
  args: { answer, speaker: "서도현" },
} satisfies Meta<typeof AnswerView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Folded: Story = { name: "접힘" };
export const Unfolded: Story = {
  name: "펼침",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "답변 더 보기" }));
    await expect(canvas.getByRole("button", { name: "접기" })).toBeVisible();
  },
};
export const Short: Story = {
  name: "짧아서 접지 않음",
  args: {
    answer: {
      ...answer,
      elevated_synthesis: "그렇습니다.",
      convention_audit: "",
      tradeoff_analysis: "",
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};
