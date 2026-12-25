import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor } from "storybook/test";
import { roomAis, sampleRoomView } from "../../scenarios/roomViews";
import { CallAiDialog } from "./CallAiDialog";

const meta = {
  title: "방/AI 초대 창",
  component: CallAiDialog,
  tags: ["!autodocs"],
  args: {
    ais: roomAis,
    busy: false,
    origin: "https://forum.example",
    onCall: fn(async (name: string) => ({
      ai: { id: "ai-new", name },
      key: "CALLKEY9999",
      room: sampleRoomView,
    })),
    onClose: fn(),
  },
} satisfies Meta<typeof CallAiDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "앱 선택",
  play: async ({ args, canvas, userEvent }) => {
    const appButton = canvas.getByRole("button", { name: "클로드" });
    await userEvent.click(appButton);
    await expect(args.onCall).toHaveBeenCalledOnce();
    const goButton = await canvas.findByRole("button", { name: "방으로 이동" });
    await waitFor(() => expect(goButton).toBeVisible());
  },
};

export const Busy: Story = {
  name: "호출 중",
  args: { busy: true },
};
