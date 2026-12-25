import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { answer, questions } from "../../scenarios/moments";
import { QaBoard } from "./QaBoard";

const meta = {
  title: "조합/질문과 의견",
  component: QaBoard,
  args: {
    items: questions,
    busy: false,
    speakerName: () => "서도현",
    onSay: fn(async () => true),
    onAddContribution: fn(),
    onUpvote: fn(),
    onMerge: fn(),
    onDefer: fn(),
    onRequestAnswer: fn(),
  },
} satisfies Meta<typeof QaBoard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Waiting: Story = { name: "답변을 기다리는 질문들" };
export const Empty: Story = {
  name: "처음에는 적는 칸만 있다",
  args: { items: [] },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox"), "가장 먼저 확인할 것은?{Enter}");
    await expect(args.onSay).toHaveBeenCalledWith("가장 먼저 확인할 것은?");
  },
};
const [first, second] = questions;
export const Answering: Story = {
  name: "지금 답하는 질문이 맨 위에 있다",
  args: { items: [first, { ...second, upvotes: 0 }], answeringId: second.id, busy: true },
  play: async ({ canvas }) => {
    const [top] = canvas.getAllByRole("listitem");
    await expect(top).toHaveTextContent("답변 준비 중");
    await expect(top).toHaveTextContent(second.prompt);
  },
};
export const Answered: Story = {
  name: "답변 완료",
  args: { items: [{ ...first, status: "answered", answer }] },
};
export const Watching: Story = { name: "관람 중", args: { items: [], readOnly: true } };
