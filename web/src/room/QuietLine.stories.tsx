import type { Meta, StoryObj } from "@storybook/react-vite";
import { QuietLine } from "./QuietLine";

const meta = {
  title: "방/한 줄 안내",
  component: QuietLine,
  args: {
    text: "이 방은 현재 기기에만 저장돼요.",
    children: (
      <a href="#login" className="btn btn-plain text-label">
        계정에 저장
      </a>
    ),
  },
} satisfies Meta<typeof QuietLine>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
