import type { Meta, StoryObj } from "@storybook/react-vite";
import { CopyButton } from "./CopyButton";

const meta = {
  title: "부품/복사 단추",
  component: CopyButton,
  args: { label: "문서", value: "복사할 글" },
} satisfies Meta<typeof CopyButton>;
export default meta;

export const Default: StoryObj<typeof meta> = { name: "기본" };
