import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { decision } from "../../scenarios/moments";
import { DecisionView } from "./DecisionView";

const meta = {
  title: "조합/비교 결과",
  component: DecisionView,
  args: { decision },
} satisfies Meta<typeof DecisionView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const Unfolded: Story = {
  name: "기준별로 펼치면",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText("기준별 비교"));
    await expect(canvas.getByText(decision.options[0].scores[0].reason)).toBeVisible();
  },
};
export const Settled: Story = {
  name: "무엇을 중시해도 같은 추천",
  args: {
    decision: {
      ...decision,
      flips: [],
      options: decision.options.map((option, index) =>
        index === 0 ? option : { ...option, dominated_by: decision.options[0].id },
      ),
    },
  },
};
export const LongWords: Story = {
  name: "긴 이름",
  args: {
    decision: {
      ...decision,
      options: decision.options.map((option) => ({
        ...option,
        title: `${option.title} 그리고 담당자를 따로 두어 석 달마다 결과를 다시 확인하기`,
      })),
    },
  },
};
