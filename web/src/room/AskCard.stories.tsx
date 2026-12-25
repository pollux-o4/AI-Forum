import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import {
  chooseAsk,
  closedAsk,
  disputedAsk,
  NOW,
  opinionAsk,
  pickle,
  roomAis,
  roomNames,
  workAsk,
} from "../../scenarios/roomViews";
import { AskCard } from "./AskCard";

const meta = {
  title: "방/요청 카드",
  component: AskCard,
  args: {
    ask: opinionAsk,
    ais: roomAis,
    names: roomNames,
    waits: [pickle.id],
    due: "2026-12-23T10:00:00Z",
    busy: false,
    now: NOW,
    onAct: fn(async () => true),
    onRead: fn(async () => "자세한 내용입니다."),
  },
  decorators: [
    (Story) => (
      <ol className="list-none p-0">
        <Story />
      </ol>
    ),
  ],
} satisfies Meta<typeof AskCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Gathering: Story = {
  name: "의견 모으는 중",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "바로 진행" }));
    await expect(args.onAct).toHaveBeenCalledWith({ kind: "skip", ask: opinionAsk.seq });
  },
};

export const Disputing: Story = {
  name: "반론에 답하는 중",
  args: { ask: disputedAsk },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("의견 갈림")).toBeVisible();
    await expect(canvas.getByText("정리됨")).toBeVisible();
    await expect(canvas.getByText(/까지 답이 없으면/)).toBeVisible();
  },
};

export const Choosing: Story = {
  name: "의견이 갈린 채로 선택",
  args: { ask: { ...chooseAsk, points: disputedAsk.points }, waits: [], due: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/의견 갈림 1개/)).toBeVisible();
  },
};

export const Working: Story = {
  name: "작업 중",
  args: { ask: workAsk, waits: [] },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "확인" }));
    await expect(args.onAct).toHaveBeenCalledWith({ kind: "confirm", ask: workAsk.seq });
  },
};

export const Closed: Story = {
  name: "완료",
  args: { ask: closedAsk, waits: [] },
};
