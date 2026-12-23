import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, within } from "storybook/test";
import { ForumScenario } from "./ForumScenario";

const meta = {
  title: "상황/이용량",
  component: ForumScenario,
  parameters: { layout: "fullscreen", controls: { disable: true } },
  tags: ["!autodocs"],
} satisfies Meta<typeof ForumScenario>;
export default meta;
type Story = StoryObj<typeof meta>;

const QUESTION = "사무실을 구할까, 재택을 유지할까?";

export const Quick: Story = {
  name: "결정할 일이 있다 → 핵심만 빠르게 보면",
  args: { credits: 7 },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "새로 시작" }));
    await userEvent.type(await screen.findByLabelText("무엇을 결정하고 싶나요?"), QUESTION);
    await userEvent.click(screen.getByRole("button", { name: "분석하기" }));
    const result = await screen.findByRole("dialog", { name: QUESTION });
    await expect(within(result).getByText("추천이 바뀌는 조건")).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "남은 이용량 6" })).toBeInTheDocument();
  },
};
export const Spent: Story = {
  name: "이용량을 다 썼다 → 분석하려 하면",
  args: { credits: 0, canBuy: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "새로 시작" }));
    const question = await screen.findByLabelText("무엇을 결정하고 싶나요?");
    await userEvent.type(question, QUESTION);
    await userEvent.click(screen.getByRole("button", { name: "이어 쓰는 방법 보기" }));
    await expect(await screen.findByText("계속되는 것")).toBeInTheDocument();
    await expect(question).toHaveValue(QUESTION);
  },
};
export const Watching: Story = {
  name: "주소를 받았다 → 남의 포럼을 열면",
  args: { moment: "panel", watching: true },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/구경하는 중입니다/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "다음 발언" })).toBeNull();
  },
};
