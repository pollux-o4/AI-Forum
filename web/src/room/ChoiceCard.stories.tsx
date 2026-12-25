import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { chooseAsk, roomNames, sampleDecision } from "../../scenarios/roomViews";
import { ChoiceCard } from "./ChoiceCard";

const meta = {
  title: "방/추천 카드",
  component: ChoiceCard,
  args: {
    decision: sampleDecision,
    plans: chooseAsk.plans,
    busy: false,
    nameOf: (id: string) => roomNames[id] ?? id,
    onChoose: fn(),
  },
} satisfies Meta<typeof ChoiceCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const AcceptRecommended: Story = {
  name: "추천안으로 진행",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "추천안으로 진행" }));
    await expect(args.onChoose).toHaveBeenCalledWith("gangneung");
  },
};

export const CompareAndPickOther: Story = {
  name: "비교 창에서 다른 안 선택",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "다른 안과 비교" }));
    await userEvent.click(await canvas.findByRole("button", { name: /경주 1박 2일/ }));
    await expect(args.onChoose).toHaveBeenCalledWith("gyeongju");
  },
};

export const Tied: Story = {
  name: "동점 안 있음",
  args: { decision: { ...sampleDecision, tied_ids: ["gyeongju"] } },
};
