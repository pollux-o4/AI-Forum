import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { InvitePanel } from "./InvitePanel";

const meta = {
  title: "조합/내 AI 초대",
  component: InvitePanel,
  args: {
    disabled: false,
    mcpUrl: "https://forum.example/mcp",
    guests: [],
    speakerName: () => "서도현",
    onInvite: fn(async () => ({ code: "EXAMPLECODE", expires_at: "2027-01-01T00:00:00Z" })),
  },
} satisfies Meta<typeof InvitePanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "기본",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "초대 문장 만들기" }));
    await expect(await canvas.findByText(/EXAMPLECODE/)).toBeVisible();
  },
};
export const Seated: Story = {
  name: "손님이 앉아 있음",
  args: { guests: [{ participant_id: "a", guest_name: "내 노트북의 AI" }] },
};
