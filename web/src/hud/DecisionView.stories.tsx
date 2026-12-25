import type { Meta, StoryObj } from "@storybook/react-vite";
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
export const Tied: Story = {
  name: "점수가 같은 안이 있음",
  args: { decision: { ...decision, tied_ids: [decision.options[1].id] } },
};
