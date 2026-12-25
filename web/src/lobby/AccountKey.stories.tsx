import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { AccountKey } from "./AccountKey";

const meta = {
  title: "로비/AccountKey",
  component: AccountKey,
  args: {
    busy: false,
    onMakeKey: fn(async () => "EXAMPLEKEY7Q2M"),
    onRestore: fn(async () => true),
  },
} satisfies Meta<typeof AccountKey>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "기본",
};
