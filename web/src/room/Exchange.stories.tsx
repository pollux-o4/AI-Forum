import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { talkCombined, talkLeading, talkShared, talkStuck } from "../../scenarios/pcRoom";
import { closedAsk, roomAis, roomNames } from "../../scenarios/roomViews";
import type { RoomView } from "../protocol/room";
import { Exchange } from "./Exchange";

const last = ({ asks, ais, names }: RoomView) => ({ ask: asks[asks.length - 1], ais, names });

const meta = {
  title: "방/주고받는 말",
  component: Exchange,
  args: {
    ...last(talkShared),
    waits: [],
    busy: false,
    now: Date.now(),
    onAct: fn(async () => true),
    onRead: fn(async () => null),
    fileHref: () => "#file",
  },
} satisfies Meta<typeof Exchange>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Leading: Story = {
  name: "답을 준비하는 중에 멈춘다",
  args: last(talkLeading),
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByText("답을 준비하고 있어요")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "중단" }));
    await expect(args.onAct).toHaveBeenCalledWith({ kind: "stop", ask: args.ask.seq });
  },
};

export const Shared: Story = {
  name: "나눠 하고, 자리에 없는 AI는 언제 오는지 보인다",
  play: async ({ canvas }) => {
    await expect(canvas.getByText("3개 중 1개 완료")).toBeVisible();
    await expect(canvas.getByText(/쯤 시작/)).toBeVisible();
  },
};

export const Combined: Story = {
  name: "합친 결과가 먼저고, 나눠 한 일은 접혀 있다",
  args: last(talkCombined),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: /계획 열기/ })).toBeVisible();
    await expect(canvas.getByText("나눠 한 일 2개")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "중단" })).toBeNull();
  },
};

export const Stuck: Story = {
  name: "답할 AI가 없으면 이유와 다시 시도를 보인다",
  args: last(talkStuck),
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "다시 시도" }));
    await expect(args.onAct).toHaveBeenCalledWith({ kind: "retry", ask: args.ask.seq });
  },
};

export const Answered: Story = {
  name: "한 AI에게 부탁한 일이 끝났다",
  args: { ask: closedAsk, ais: roomAis, names: roomNames },
};
