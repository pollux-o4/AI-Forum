import type { Meta, StoryObj } from "@storybook/react-vite";
import { Avatar } from "./Avatar";

const meta = {
  title: "부품/얼굴표",
  component: Avatar,
  args: { name: "서도현" },
} satisfies Meta<typeof Avatar>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const Many: Story = {
  name: "여러 사람",
  render: () => (
    <div style={{ display: "flex", gap: 8 }}>
      {["한지우", "서도현", "민채린", "강태윤", "윤서아", "나", "Ada"].map((name) => (
        <Avatar key={name} name={name} />
      ))}
    </div>
  ),
};
