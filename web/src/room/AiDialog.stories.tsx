import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { NOW, pickle, sampleRoomView } from "../../scenarios/roomViews";
import { EXAMPLE_APP } from "../protocol/room";
import { AiDialog } from "./AiDialog";

const meta = {
  title: "방/AI 정보 창",
  component: AiDialog,
  tags: ["!autodocs"],
  args: {
    ai: pickle,
    local: false,
    busy: false,
    now: NOW,
    origin: "https://forum.example",
    onRenew: fn(async () => ({
      ai: { id: pickle.id, name: pickle.name },
      key: "NEWKEY1234",
      room: sampleRoomView,
    })),
    onRemove: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof AiDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "들어온 AI",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "연결 문장 다시 받기" }));
    await expect(args.onRenew).toHaveBeenCalledOnce();
    await expect(await canvas.findByText("NEWKEY1234", { exact: false })).toBeInTheDocument();
  },
};

export const NotJoined: Story = {
  name: "아직 들어오지 않음",
  args: { ai: { ...pickle, state: "new", seen_at: undefined } },
};

export const Example: Story = {
  name: "예시 AI",
  args: { ai: { ...pickle, app: EXAMPLE_APP, state: "resting" } },
};

export const OnThisPc: Story = {
  name: "이 PC의 AI",
  args: {
    ai: { ...pickle, name: "꼼꼼한 코덱스", lens: "위험, 비용, 빠진 조건을 먼저 확인한다." },
    local: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "연결 문장 다시 받기" })).toBeNull();
  },
};
