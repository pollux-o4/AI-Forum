import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { starters } from "../../scenarios/moments";
import { AskHero } from "./AskHero";
import { FORUM_WORDS } from "./heroWords";

const meta = {
  title: "로비/AskHero",
  component: AskHero,
  args: {
    words: FORUM_WORDS,
    starters,
    note: "예시 대본으로 진행돼요. 실제 분석이 아니에요.",
    otherWay: "무대와 연사 고르기",
    onStart: fn(async () => false),
    onChoose: fn(),
  },
} satisfies Meta<typeof AskHero>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const PickAndEdit: Story = {
  name: "추천 주제를 고쳐서 시작한다",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: starters[0].title }));
    const topic = canvas.getByRole("textbox", { name: "결정할 주제" });
    await expect(topic).toHaveValue(starters[0].topic);
    await userEvent.type(topic, " 내년까지");
    await userEvent.click(canvas.getByRole("button", { name: "시작" }));
    await expect(args.onStart).toHaveBeenCalledWith(`${starters[0].topic} 내년까지`);
  },
};
export const Starting: Story = { name: "시작하는 중", args: { busy: true } };
