import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { events } from "../../scenarios/moments";
import { StageControls } from "./StageControls";

const meta = {
  title: "조합/발언과 진행",
  component: StageControls,
  args: {
    scripted: false,
    watching: false,
    event: events[1],
    speakerName: "서도현",
    replaying: false,
    status: "running",
    mode: "manual_intervention",
    busy: false,
    speaking: false,
    onStart: fn(),
    onNextTurn: fn(),
    onPauseToggle: fn(),
    onModeChange: fn(),
    onExitReplay: fn(),
  },
} satisfies Meta<typeof StageControls>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Running: Story = {
  name: "진행 중",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "다음 발언" }));
    await expect(args.onNextTurn).toHaveBeenCalledOnce();
  },
};
export const Draft: Story = { name: "시작 전", args: { status: "draft", event: null } };
export const Speaking: Story = {
  name: "발언 준비 중에도 멈출 수 있다",
  args: { busy: true, speaking: true },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole("button", { name: "발언 준비 중…" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "일시정지" }));
    await expect(args.onPauseToggle).toHaveBeenCalledOnce();
  },
};
export const Paused: Story = { name: "일시정지", args: { status: "paused" } };
export const Auto: Story = { name: "자동 진행", args: { mode: "auto_mode" } };
export const Replaying: Story = { name: "다시 보는 중", args: { replaying: true } };
export const Completed: Story = { name: "종료", args: { status: "completed" } };
export const Scripted: Story = { name: "예시 대본", args: { scripted: true } };
export const Watching: Story = { name: "구경하는 중", args: { watching: true } };
