import type { Meta, StoryObj } from "@storybook/react-vite";
import { KeepLine } from "./KeepLine";

const meta = {
  title: "방/보관 안내 줄",
  component: KeepLine,
  args: {
    href: "/login?back=%2Froom%2Froom-1",
  },
} satisfies Meta<typeof KeepLine>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "기본",
};
