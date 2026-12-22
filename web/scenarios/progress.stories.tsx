import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";
import { ForumScenario } from "./ForumScenario";

const meta = {
  title: "상황/진행",
  component: ForumScenario,
  parameters: { layout: "fullscreen", controls: { disable: true } },
  tags: ["!autodocs"],
} satisfies Meta<typeof ForumScenario>;
export default meta;
type Story = StoryObj<typeof meta>;

export const FirstVisit: Story = { name: "포럼이 하나도 없을 때", args: { empty: true } };
export const CreateFirst: Story = {
  name: "포럼이 없을 때 → 주제를 골라 만들면",
  args: { empty: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "주제 고르기" }));
    await userEvent.click(await canvas.findByRole("button", { name: "포럼 만들기" }));
    await expect(await canvas.findByRole("button", { name: "포럼 시작" })).toBeEnabled();
  },
};
export const Draft: Story = { name: "시작 전", args: { moment: "draft" } };
export const Start: Story = {
  name: "시작 전 → 포럼을 시작하면",
  args: { moment: "draft" },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "포럼 시작" }));
    await expect(await canvas.findByRole("button", { name: "다음 발언" })).toBeEnabled();
    await expect(canvas.getByRole("region", { name: "발언과 진행" })).toHaveTextContent("한지우");
  },
};
export const Debate: Story = { name: "패널 토의 중", args: { moment: "debate" } };
export const Pause: Story = {
  name: "진행 중 → 일시정지하면",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "일시정지" }));
    await expect(await canvas.findByRole("button", { name: "재개" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "다음 발언" })).toBeDisabled();
  },
};
export const PauseWhileSpeaking: Story = {
  name: "발언을 기다리는 중 → 일시정지하면",
  args: { waiting: ["stepSession"] },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "다음 발언" }));
    await canvas.findByRole("button", { name: "발언 준비 중…" });
    await userEvent.click(canvas.getByRole("button", { name: "일시정지" }));
    await expect(await canvas.findByRole("button", { name: "재개" })).toBeVisible();
  },
};
export const CallWhilePaused: Story = {
  name: "일시정지 중 → 연사에게 발언권을 주면",
  args: { paused: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: /^서도현, / }));
    await userEvent.click(await canvas.findByRole("button", { name: "발언권 주기" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("재개하면 바로 발언합니다");
  },
};
export const Finish: Story = {
  name: "마지막 발언 → 끝나면",
  args: { moment: "beforeEnd" },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "다음 발언" }));
    await expect(await canvas.findByRole("button", { name: "포럼 종료됨" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "회의록" })).toBeVisible();
  },
};
export const OpenProceedings: Story = {
  name: "포럼 종료 → 회의록을 열면",
  args: { moment: "completed" },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "회의록" }));
    const agreements = await canvas.findByRole("heading", { name: "합의한 점" });
    await waitFor(() => expect(agreements).toBeVisible());
  },
};
