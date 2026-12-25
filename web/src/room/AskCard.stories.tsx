import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import {
  closedAsk,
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
