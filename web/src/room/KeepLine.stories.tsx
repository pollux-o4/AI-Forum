import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";
import { KeepLine } from "./KeepLine";

const meta = {
  title: "방/보관 안내 줄",
  component: KeepLine,
  args: {
    methods: ["kakao", "google"],
    back: "/room/room-1",
  },
} satisfies Meta<typeof KeepLine>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {
  name: "접혀 있음",
};

export const OpenDialog: Story = {
  name: "보관 창 열기",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "보관하기" }));
    const dialog = await canvas.findByRole("dialog", { name: "방 보관하기" });
    await waitFor(() => expect(dialog).toBeVisible());
  },
};
