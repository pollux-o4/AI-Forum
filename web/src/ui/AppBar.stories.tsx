import type { Meta, StoryObj } from "@storybook/react-vite";
import { AppBar } from "./AppBar";

const meta = {
  title: "부품/AppBar",
  component: AppBar,
  parameters: { layout: "fullscreen" },
  args: { width: "max-w-6xl" },
} satisfies Meta<typeof AppBar>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "기본",
};

export const WithActions: Story = {
  name: "오른쪽 할 일과 연결 알림",
  args: {
    syncNotice: "다시 연결하는 중",
    actions: (
      <button type="button" className="btn">
        로그인
      </button>
    ),
  },
};
