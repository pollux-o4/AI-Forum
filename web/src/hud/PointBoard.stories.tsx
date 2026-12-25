import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { at } from "../../scenarios/moments";
import { shortName } from "../protocol/labels";
import { PointBoard } from "./PointBoard";

const debate = at("debate");
const events = debate.stage_events ?? [];
const points = debate.points ?? [];

const meta = {
  title: "조합/쟁점",
  component: PointBoard,
  args: {
    points,
    currentId: events.at(-1)?.issue_id,
    nameOf: (id) =>
      shortName(debate.session.participants.find((person) => person.id === id)?.name ?? "연사"),
    eventOf: (point) => events.find((event) => event.seq === point.seq)?.id,
    replayId: null,
    onReplay: fn(),
  },
} satisfies Meta<typeof PointBoard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Debating: Story = {
  name: "토론 중 → 발언을 다시 보면",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: /발언 다시 보기/ })[0]);
    await expect(args.onReplay).toHaveBeenCalledOnce();
  },
};
export const Continued: Story = {
  name: "지난 포럼에서 이어받음",
  args: {
    currentId: undefined,
    carried: {
      session_id: "before",
      topic: debate.session.topic,
      chosen: "그쪽 사람을 먼저 만나 보기",
      outcome: "하루 같이 일해 보니 생각보다 잘 맞았어요",
      points,
    },
  },
};
export const AllSettled: Story = {
  name: "모두 정리됨",
  args: { points: points.map((point) => ({ ...point, status: "settled" })), currentId: undefined },
};
export const Empty: Story = { name: "아직 쟁점이 없음", args: { points: [] } };
