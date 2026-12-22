import type { Meta, StoryObj } from "@storybook/react-vite";
import { CopyField } from "./CopyField";

const meta = {
  title: "부품/복사할 글",
  component: CopyField,
  args: { label: "주소", value: "https://forum.example/mcp" },
} satisfies Meta<typeof CopyField>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const Long: Story = { name: "긴 글", args: { value: "아주긴열쇠".repeat(40) } };
