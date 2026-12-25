import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { decision } from "../../scenarios/moments";
import { DecisionDialog } from "./DecisionDialog";

const meta = {
  title: "조합/DecisionDialog",
  component: DecisionDialog,
  args: { decision, onClose: fn() },
} satisfies Meta<typeof DecisionDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "기본",
};
