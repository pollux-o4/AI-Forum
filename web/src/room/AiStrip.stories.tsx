import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { muse, NOW, pickle, roomAis } from "../../scenarios/roomViews";
import { EXAMPLE_APP } from "../protocol/room";
import { AiStrip } from "./AiStrip";

const meta = {
  title: "방/AI 줄",
  component: AiStrip,
  args: {
    ais: roomAis,
    now: NOW,
    onCall: fn(),
    onOpen: fn(),
  },
} satisfies Meta<typeof AiStrip>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "기본",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /피클.*쯤 확인/ }));
    await expect(args.onOpen).toHaveBeenCalledWith(pickle);
    await userEvent.click(canvas.getByRole("button", { name: "AI 초대" }));
    await expect(args.onCall).toHaveBeenCalledOnce();
  },
};

export const Full: Story = {
  name: "자리가 다 참",
  args: {
    ais: [
      pickle,
      muse,
      { id: "a3", name: "셋", app: "claude", state: "resting" },
      { id: "a4", name: "넷", app: "claude", state: "new" },
      { id: "a5", name: "다섯", app: "claude", state: "resting" },
      { id: "a6", name: "여섯", app: "claude", state: "working" },
    ],
    onCall: undefined,
  },
};

export const Example: Story = {
  name: "예시 AI",
  args: {
    ais: [
      { ...pickle, app: EXAMPLE_APP, state: "resting" },
      { ...muse, app: EXAMPLE_APP, state: "resting" },
    ],
  },
};

export const SignedOut: Story = {
  name: "PC의 AI 로그인이 만료됨",
  args: {
    ais: [
      { ...pickle, app: "pc-claude", state: "resting", problem: "클로드 로그인이 만료됐어요." },
      { ...muse, app: "pc-codex", state: "resting" },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: /답할 수 없음/ })).toBeVisible();
  },
};
