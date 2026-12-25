import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { sampleSpaces } from "../../scenarios/fakeHome";
import { RemoveDialog } from "./RemoveDialog";

const meta = {
  title: "로비/RemoveDialog",
  component: RemoveDialog,
  args: {
    busy: false,
    onRemove: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof RemoveDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Room: Story = {
  name: "AI 방 삭제",
  args: { space: sampleSpaces[0] },
};

export const Forum: Story = {
  name: "포럼 삭제",
  args: { space: sampleSpaces[1] },
};
