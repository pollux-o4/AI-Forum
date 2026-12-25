import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { answer, at } from "../../scenarios/moments";
import type { QaBoardItem } from "../protocol/forum";
import { QaCard } from "./QaCard";

const [item, other] = at("opening").qa_items as QaBoardItem[];

const meta = {
  title: "조합/질문 카드",
  component: QaCard,
  decorators: [
    (Story) => (
      <ul>
        <Story />
      </ul>
    ),
  ],
  args: {
    item,
    mergeCandidates: [other],
    busy: false,
    speakerName: () => "서도현",
    onAddContribution: fn(),
    onUpvote: fn(),
    onMerge: fn(),
    onDefer: fn(),
    onRequestAnswer: fn(),
  },
} satisfies Meta<typeof QaCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Answered: Story = {
  name: "답변 완료",
  args: { item: { ...item, status: "answered", answer } },
};
export const Deferred: Story = { name: "나중에", args: { item: { ...item, status: "deferred" } } };
export const Merged: Story = { name: "합쳐짐", args: { item: { ...item, status: "merged" } } };
export const Merge: Story = {
  name: "합치기 전에 되돌릴 수 없음을 알린다",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "더 보기" }));
    await userEvent.click(canvas.getByRole("button", { name: "합치기" }));
    await expect(canvas.getByText(/다시 나눌 수/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: other.prompt }));
    await expect(args.onMerge).toHaveBeenCalledWith(item.id, other.id);
  },
};
