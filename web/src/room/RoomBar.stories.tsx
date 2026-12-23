import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { sampleRoomView } from "../../scenarios/roomViews";
import { RoomBar } from "./RoomBar";

const meta = {
  title: "방/상단 막대",
  component: RoomBar,
  args: {
    rooms: [sampleRoomView.room, { id: "room-2", title: "집들이 준비", auto: false }],
    activeId: sampleRoomView.room.id,
    onSelect: fn(),
    onNewRoom: fn(),
    onOpenSettings: fn(),
  },
} satisfies Meta<typeof RoomBar>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "기본",
};

export const Reconnecting: Story = {
  name: "다시 연결하는 중",
  args: { syncNotice: "다시 연결하는 중" },
};

export const Empty: Story = {
  name: "방 없음",
  args: { rooms: [], activeId: "" },
};
