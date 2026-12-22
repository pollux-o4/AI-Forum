import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { at } from "../../scenarios/moments";
import type { QaBoardItem } from "../protocol/forum";
import { QaBoard } from "./QaBoard";

const items = at("opening").qa_items as QaBoardItem[];

const meta = {
  title: "조합/질문 모음",
  component: QaBoard,
  args: {
    items,
    issues: [],
    busy: false,
    speakerName: () => "서도현",
    onSubmitQuestion: fn(),
    onAddContribution: fn(),
    onUpvote: fn(),
    onMerge: fn(),
    onDefer: fn(),
    onRequestAnswer: fn(),
  },
} satisfies Meta<typeof QaBoard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const Empty: Story = { name: "질문이 없음", args: { items: [] } };
export const Answered: Story = {
  name: "모두 답변됨",
  args: { items: at("completed").qa_items as QaBoardItem[] },
};
