import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { at } from "../../scenarios/moments";
import type { ForumProceedings } from "../protocol/forum";
import { ProceedingsModal } from "./ProceedingsModal";

const proceedings = at("completed").proceedings as ForumProceedings;

const meta = {
  title: "조합/토론 결과",
  component: ProceedingsModal,
  tags: ["!autodocs"],
  args: { proceedings, onClose: fn(), onDownloadMarkdown: fn(), onStartSpinOff: fn() },
} satisfies Meta<typeof ProceedingsModal>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const NoConclusion: Story = {
  name: "합의가 없음",
  args: { proceedings: { ...proceedings, agreements: [], open_tradeoffs: [] } },
};
export const SpinOff: Story = {
  name: "남은 쟁점으로 새 포럼",
  args: { proceedings: { ...proceedings, open_tradeoffs: ["전환 비용은 누가 부담하는가"] } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "이 주제로 새 포럼" }));
    await expect(args.onStartSpinOff).toHaveBeenCalledWith("전환 비용은 누가 부담하는가");
  },
};
