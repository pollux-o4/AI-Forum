import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { at } from "../../scenarios/moments";
import type { ForumProceedings } from "../protocol/forum";
import { shortName } from "../protocol/labels";
import { ProceedingsModal } from "./ProceedingsModal";

const { session, proceedings: result } = at("completed");
const proceedings = result as ForumProceedings;
const speakerName = (id: string) =>
  shortName(session.participants.find((person) => person.id === id)?.name ?? "연사");

const meta = {
  title: "조합/토론 결과",
  component: ProceedingsModal,
  tags: ["!autodocs"],
  args: { proceedings, onClose: fn(), onDownloadMarkdown: fn(), speakerName, onFollowUp: fn() },
} satisfies Meta<typeof ProceedingsModal>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const NothingSettled: Story = {
  name: "정리된 쟁점이 없음",
  args: { proceedings: { ...proceedings, points: [] } },
};
export const FollowUp: Story = {
  name: "해 본 결과를 적고 이어서 토론하기",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText("실제로 해 본 결과 (선택)"), "생각보다 비쌌다");
    await userEvent.click(canvas.getByRole("button", { name: "이어서 토론하기" }));
    await expect(args.onFollowUp).toHaveBeenCalledWith({
      topic: undefined,
      outcome: "생각보다 비쌌다",
    });
  },
};
export const OnePoint: Story = {
  name: "남은 쟁점 하나로 새 포럼",
  args: {
    proceedings: {
      ...proceedings,
      points: [{ id: "cost", title: "전환 비용은 누가 부담하는가", status: "contested", seq: 3 }],
    },
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /이 쟁점으로 토론/ }));
    await expect(args.onFollowUp).toHaveBeenCalledWith({
      topic: "전환 비용은 누가 부담하는가",
      outcome: undefined,
    });
  },
};
export const Watching: Story = { name: "남이 연 포럼의 결과", args: { onFollowUp: undefined } };
