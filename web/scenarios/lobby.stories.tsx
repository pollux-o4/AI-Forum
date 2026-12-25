import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, within } from "storybook/test";
import { LobbyApp } from "../src/LobbyApp";
import { fakeHome, type HomeSituation, manySpaces, sampleSpaces } from "./fakeHome";

function LobbyScenario(situation: HomeSituation) {
  const { lobby } = fakeHome(situation);
  return <LobbyApp connect={() => ({ ...lobby, go: fn() })} />;
}

const meta = {
  title: "상황/로비",
  component: LobbyScenario,
  parameters: { layout: "fullscreen", controls: { disable: true } },
  tags: ["!autodocs"],
} satisfies Meta<typeof LobbyScenario>;
export default meta;
type Story = StoryObj<typeof meta>;

const QUESTION = "사무실을 구할까, 재택을 유지할까?";

export const FirstVisit: Story = {
  name: "처음 왔다",
  args: { spaces: [] },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "무엇을 결정하고 싶나요?" }),
    ).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "먼저 둘러보세요" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "내 AI 방 만들기" })).toBeVisible();
  },
};

export const WaitingForMe: Story = {
  name: "내 답을 기다리는 방이 있다",
  args: { spaces: sampleSpaces },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("내 답을 기다려요 · 2개")).toBeVisible();
  },
};

export const AskKeepsTopic: Story = {
  name: "질문을 적고 시작하면 창에 그대로 있다",
  args: { credits: 7 },
  play: async ({ canvas, userEvent }) => {
    const input = await canvas.findByLabelText("결정할 일");
    await userEvent.type(input, QUESTION);
    await userEvent.click(canvas.getByRole("button", { name: "시작" }));
    const field = await screen.findByLabelText("무엇을 결정하고 싶나요?");
    await expect(field).toHaveValue(QUESTION);
  },
};

export const QuickAnalysis: Story = {
  name: "핵심만 빠르게 보면 결과가 열린다",
  args: { credits: 7 },
  play: async ({ canvas, userEvent }) => {
    const input = await canvas.findByLabelText("결정할 일");
    await userEvent.type(input, QUESTION);
    await userEvent.click(canvas.getByRole("button", { name: "시작" }));
    await userEvent.click(await screen.findByRole("button", { name: "분석하기" }));
    const result = await screen.findByRole("dialog", { name: QUESTION });
    await expect(within(result).getByText("추천이 바뀌는 조건")).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "남은 이용량 6" })).toBeInTheDocument();
  },
};

export const SpentAllowance: Story = {
  name: "이용량을 다 썼다",
  args: { credits: 0, canBuy: true },
  play: async ({ canvas, userEvent }) => {
    const input = await canvas.findByLabelText("결정할 일");
    await userEvent.type(input, QUESTION);
    await userEvent.click(canvas.getByRole("button", { name: "시작" }));
    const field = await screen.findByLabelText("무엇을 결정하고 싶나요?");
    await userEvent.click(screen.getByRole("button", { name: "이어 쓰는 방법 보기" }));
    await expect(await screen.findByText("계속되는 것")).toBeInTheDocument();
    await expect(field).toHaveValue(QUESTION);
  },
};

export const RemoveSpace: Story = {
  name: "지우면 사라진다",
  args: { spaces: sampleSpaces },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "주말 여행 방 지우기" }));
    const dialog = await screen.findByRole("dialog", { name: "AI 방 지우기" });
    await userEvent.click(within(dialog).getByRole("button", { name: "지우기" }));
    await expect(canvas.queryByText("주말 여행 방")).toBeNull();
  },
};

export const RemoveFails: Story = {
  name: "지우지 못하면 남는다",
  args: { spaces: sampleSpaces, failRemove: "Failed to fetch" },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "주말 여행 방 지우기" }));
    const dialog = await screen.findByRole("dialog", { name: "AI 방 지우기" });
    await userEvent.click(within(dialog).getByRole("button", { name: "지우기" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("서버에 연결할 수 없습니다");
    await expect(canvas.getByRole("link", { name: "주말 여행 방" })).toBeVisible();
  },
};

export const LoadFailedRetry: Story = {
  name: "목록을 불러오지 못했다 → 다시 시도",
  args: { spaces: sampleSpaces, failHomeOnce: true },
  play: async ({ canvas, userEvent }) => {
    await expect(
      await canvas.findByRole("heading", { name: "목록을 불러오지 못했습니다" }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "다시 시도" }));
    await expect(await canvas.findByText("주말 여행 방")).toBeVisible();
  },
};

export const ManySpaces: Story = {
  name: "개수가 많다 → 더 보기와 종류 고르기",
  args: { spaces: manySpaces },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "4개 더 보기" }));
    await expect(canvas.getByRole("link", { name: "내 AI 방 만들기" })).toBeVisible();
    await userEvent.click(canvas.getByRole("radio", { name: "포럼" }));
    await expect(canvas.queryByText("AI 방 2")).toBeNull();
    await expect(canvas.getByText("토론 1")).toBeVisible();
  },
};
