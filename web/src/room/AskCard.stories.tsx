import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { pcOneLeft, pcStuck, pcThinking } from "../../scenarios/pcRoom";
import {
  chooseAsk,
  closedAsk,
  disputedAsk,
  NOW,
  opinionAsk,
  opinionVoice,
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
    onRead: fn(async () => ({ from: pickle.id, body: "자세한 내용입니다." })),
    fileHref: () => "#file",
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
    await userEvent.click(canvas.getByRole("button", { name: "기다리지 않고 진행" }));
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

export const Joined: Story = {
  name: "자리에 없던 AI가 추천안 뒤에 의견을 더했다",
  args: {
    ask: {
      ...chooseAsk,
      opinions: [
        opinionVoice,
        {
          ai: pickle.id,
          seq: 19,
          gist: "그 주에 강풍 예보가 있어 열차가 늦을 수 있어요.",
          after: true,
        },
      ],
    },
    waits: [],
    due: undefined,
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole("region", { name: "추천안 뒤에 온 의견" })).toBeVisible();
    await expect(canvas.getByText("의견 1개")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "이 의견까지 반영해 다시 정리" }));
    await expect(args.onAct).toHaveBeenCalledWith({ kind: "retry", ask: chooseAsk.seq });
  },
};

export const StillToCome: Story = {
  name: "자리에 없는 AI를 기다리지 않고 추천안이 나왔다",
  args: {
    ask: { ...chooseAsk, opinions: [opinionVoice], later: [pickle.id] },
    waits: [],
    due: undefined,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "추천안으로 진행" })).toBeVisible();
    await expect(canvas.getByText(/나중에 도착해요/)).toBeVisible();
  },
};

export const Working: Story = {
  name: "작업 중",
  args: { ask: workAsk, waits: [] },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "완료" }));
    await expect(args.onAct).toHaveBeenCalledWith({ kind: "confirm", ask: workAsk.seq, job: 3 });
  },
};

export const Closed: Story = {
  name: "완료",
  args: { ask: closedAsk, waits: [] },
};

const pc = (view: typeof pcThinking) => ({
  ask: view.asks[0],
  ais: view.ais,
  names: view.names,
  waits: view.waits[view.asks[0].seq],
  due: undefined,
});

export const Writing: Story = {
  name: "PC의 AI가 의견을 쓰는 중",
  args: pc(pcThinking),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("의견을 쓰고 있어요")).toBeVisible();
    await expect(canvas.queryByText(/응답 대기 중/)).toBeNull();
  },
};

export const OneLeft: Story = { name: "하나가 답하지 못했다", args: pc(pcOneLeft) };

export const Stuck: Story = {
  name: "답할 AI가 없어 멈췄다",
  args: pc(pcStuck),
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole("heading", { name: "답을 받지 못했어요" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "다시 시도" }));
    await expect(args.onAct).toHaveBeenCalledWith({ kind: "retry", ask: args.ask.seq });
  },
};
