import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { decision, events } from "../../scenarios/moments";
import { StageControls } from "./StageControls";

const meta = {
  title: "조합/발언과 진행",
  component: StageControls,
  args: {
    topic: "연봉이 오르는 새 회사로 옮길까, 익숙한 지금 회사에 남을까?",
    onOpenResult: fn(),
    scripted: false,
    watching: false,
    event: events[1],
    speakerName: "서도현",
    replaying: false,
    status: "running",
    playing: true,
    busy: false,
    speaking: false,
    onStart: fn(),
    onNextTurn: fn(),
    onPlay: fn(),
    onPause: fn(),
    onExitReplay: fn(),
  },
} satisfies Meta<typeof StageControls>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Playing: Story = {
  name: "재생 중 → 일시정지",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "일시정지" }));
    await expect(args.onPause).toHaveBeenCalledOnce();
  },
};
export const Stopped: Story = {
  name: "멈춤 → 재생하거나 한 발언만",
  args: { playing: false },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "다음 발언" }));
    await expect(args.onNextTurn).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole("button", { name: "재생" }));
    await expect(args.onPlay).toHaveBeenCalledOnce();
  },
};
export const Draft: Story = {
  name: "시작 전",
  args: { status: "draft", event: null, playing: false, cost: "이용량 5 사용 · 남은 이용량 10" },
};
export const Speaking: Story = {
  name: "발언 준비 중에도 멈출 수 있다",
  args: { busy: true, speaking: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "발언 준비 중…" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "일시정지" })).toBeEnabled();
  },
};
export const Replaying: Story = { name: "다시 보기", args: { replaying: true } };
export const Completed: Story = {
  name: "끝나면 추천안이 먼저 보인다",
  args: {
    status: "completed",
    playing: false,
    pick: decision.options[0],
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByText(decision.options[0].title)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "결과 자세히 보기" }));
    await expect(args.onOpenResult).toHaveBeenCalledOnce();
  },
};
export const Scripted: Story = { name: "예시 대본", args: { scripted: true } };
export const Watching: Story = { name: "관람 중", args: { watching: true } };
