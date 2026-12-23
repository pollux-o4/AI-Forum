import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import {
  chooseAsk,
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
  title: "방/부탁 카드",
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
    await userEvent.click(canvas.getByRole("button", { name: "기다리지 않고 진행" }));
    await expect(args.onAct).toHaveBeenCalledWith({ kind: "skip", ask: opinionAsk.seq });
  },
};

export const Choosing: Story = {
  name: "고르기",
  args: { ask: chooseAsk, waits: [] },
};

export const Working: Story = {
  name: "일하는 중",
  args: { ask: workAsk, waits: [] },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "확인했어요" }));
    await expect(args.onAct).toHaveBeenCalledWith({ kind: "confirm", ask: workAsk.seq });
  },
};

export const Closed: Story = {
  name: "끝남",
  args: { ask: closedAsk, waits: [] },
};
