import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { sampleRoomView } from "../../scenarios/roomViews";
import { RoomSettings } from "./RoomSettings";

const meta = {
  title: "방/방 설정 창",
  component: RoomSettings,
  tags: ["!autodocs"],
  args: {
    room: sampleRoomView.room,
    busy: false,
    onSave: fn(async () => true),
    onClose: fn(),
  },
} satisfies Meta<typeof RoomSettings>;
export default meta;
type Story = StoryObj<typeof meta>;

export const EditRoom: Story = {
  name: "기존 방 설정",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("switch", { name: "추천대로 바로 진행" }));
    await userEvent.click(canvas.getByRole("button", { name: "저장" }));
    await expect(args.onSave).toHaveBeenCalledWith(sampleRoomView.room.title, true);
  },
};

export const NewRoom: Story = {
  name: "새 방 만들기",
  args: { room: undefined },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "방 이름" }), "여름 여행");
    await userEvent.click(canvas.getByRole("button", { name: "만들기" }));
    await expect(args.onSave).toHaveBeenCalledWith("여름 여행", false);
  },
};
