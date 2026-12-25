import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { ForumScenario } from "./ForumScenario";

const meta = {
  title: "상황/참여",
  component: ForumScenario,
  parameters: { layout: "fullscreen", controls: { disable: true } },
  tags: ["!autodocs"],
} satisfies Meta<typeof ForumScenario>;
export default meta;
type Story = StoryObj<typeof meta>;
type PlayArgs = Parameters<NonNullable<Story["play"]>>[0];

/** 말을 보태는 곳을 연다. */
const join = async ({ canvas, userEvent }: PlayArgs) =>
  userEvent.click(await canvas.findByRole("tab", { name: "참여" }));

export const Merge: Story = {
  name: "유사 질문이 둘 → 통합하면",
  args: { moment: "audience" },
  play: async (story) => {
    const { canvas, userEvent } = story;
    await join(story);
    await userEvent.click((await canvas.findAllByRole("button", { name: "더 보기" }))[0]);
    await userEvent.click(canvas.getByRole("button", { name: "통합" }));
    await userEvent.click(canvas.getByRole("button", { name: /연봉을 올려 달라고/ }));
    await expect(await canvas.findByText(/유사 질문 1개 포함/)).toBeVisible();
  },
};
export const Answer: Story = {
  name: "답변 대기 → 답변을 들으면",
  args: { moment: "audience" },
  play: async (story) => {
    const { canvas, userEvent } = story;
    await join(story);
    await userEvent.click((await canvas.findAllByRole("button", { name: "답변 요청" }))[0]);
    await expect(await canvas.findByText(/답변 완료/)).toBeVisible();
    await expect(canvas.getByRole("region", { name: "발언과 진행" })).toHaveTextContent("답변");
  },
};
export const Overtake: Story = {
  name: "추천이 적은 질문 → 추천이 쌓이면",
  args: { moment: "audience" },
  play: async (story) => {
    const { canvas, userEvent } = story;
    await join(story);
    const second = await canvas.findByRole("button", { name: "추천 9" });
    for (let count = 0; count < 6; count += 1) await userEvent.click(second);
    await expect(await canvas.findByRole("button", { name: "추천 15" })).toBeVisible();
    await expect(canvas.getAllByRole("button", { name: /^추천/ })[0]).toHaveAccessibleName(
      "추천 15",
    );
  },
};
export const SpeakUp: Story = {
  name: "진행 중 → 의견을 보내면 연사가 답한다",
  play: async (story) => {
    const { canvas, userEvent } = story;
    await join(story);
    await userEvent.type(
      await canvas.findByRole("textbox", { name: "질문이나 의견" }),
      "전환 비용부터 따져 봅시다{Enter}",
    );
    await expect(await canvas.findByText("전환 비용부터 따져 봅시다")).toBeVisible();
    await expect(await canvas.findByText(/답변 완료/)).toBeVisible();
  },
};
export const InsertPhase: Story = {
  name: "진행 중 → 발표를 추가하면",
  play: async (story) => {
    const { canvas, userEvent } = story;
    await join(story);
    await userEvent.click(await canvas.findByText("진행 설정"));
    await userEvent.click(await canvas.findByRole("button", { name: "발표 추가" }));
    await expect(await canvas.findByText("보충 발표")).toBeInTheDocument();
  },
};
export const Replay: Story = {
  name: "토의 중 → 지난 발언을 누르면",
  args: { moment: "debate" },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("tab", { name: "기록" }));
    await userEvent.click(canvas.getAllByRole("button", { name: /함께 풀어 보겠습니다/ })[0]);
    await expect(await canvas.findByRole("button", { name: "실시간으로 이동" })).toBeVisible();
  },
};
