import type { Meta, StoryObj } from "@storybook/react-vite";
import { KeepAccount } from "./KeepAccount";

const meta = {
  title: "조합/계정 보관 단추",
  component: KeepAccount,
  args: {
    methods: ["kakao", "google"],
    back: "/room",
  },
} satisfies Meta<typeof KeepAccount>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Both: Story = {
  name: "카카오와 Google",
};

export const Single: Story = {
  name: "한 가지만",
  args: { methods: ["google"] },
};
