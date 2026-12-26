import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, within } from "storybook/test";
import { LobbyApp } from "../src/LobbyApp";
import { fakeHome, type HomeSituation, manySpaces, sampleSpaces } from "./fakeHome";
import { myAis, readyPc, signedOutPc } from "./pcRoom";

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
      await canvas.findByRole("heading", { name: "어떤 결정이 필요하세요?" }),
    ).toBeVisible();
    await expect(canvas.getByRole("list", { name: "추천 주제" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "내 AI 방 만들기" })).toBeVisible();
  },
};

export const WaitingForMe: Story = {
  name: "답변이 필요한 방이 있다",
  args: { spaces: sampleSpaces },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("확인 필요 · 2개")).toBeVisible();
  },
};

export const AskKeepsTopic: Story = {
  name: "질문을 적고 다른 방식으로 시작하면 창에 그대로 있다",
  args: { credits: 7 },
  play: async ({ canvas, userEvent }) => {
    const input = await canvas.findByLabelText("결정할 주제");
    await userEvent.type(input, QUESTION);
    await userEvent.click(canvas.getByRole("button", { name: "다른 방식으로 시작" }));
    const field = await screen.findByLabelText("어떤 결정이 필요하세요?");
    await expect(field).toHaveValue(QUESTION);
  },
};

export const QuickAnalysis: Story = {
  name: "빠른 분석 보면 결과가 열린다",
  args: { credits: 7 },
  play: async ({ canvas, userEvent }) => {
    const input = await canvas.findByLabelText("결정할 주제");
    await userEvent.type(input, QUESTION);
    await userEvent.click(canvas.getByRole("button", { name: "다른 방식으로 시작" }));
    await userEvent.click(await screen.findByRole("button", { name: "분석 시작" }));
    const result = await screen.findByRole("dialog", { name: QUESTION });
    await expect(within(result).getByText("추천안")).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "남은 이용량 6" })).toBeInTheDocument();
  },
};

export const SpentAllowance: Story = {
  name: "이용량을 다 썼다",
  args: { credits: 0, canBuy: true },
  play: async ({ canvas, userEvent }) => {
    const input = await canvas.findByLabelText("결정할 주제");
    await userEvent.type(input, QUESTION);
    await userEvent.click(canvas.getByRole("button", { name: "다른 방식으로 시작" }));
    const field = await screen.findByLabelText("어떤 결정이 필요하세요?");
    await userEvent.click(screen.getByRole("button", { name: "계속 이용하는 방법" }));
    await expect(await screen.findByText("계속 이용 가능")).toBeInTheDocument();
    await expect(field).toHaveValue(QUESTION);
  },
};

export const RemoveSpace: Story = {
  name: "삭제하면 목록에서 제외된다",
  args: { spaces: sampleSpaces },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "주말 여행 방 삭제" }));
    const dialog = await screen.findByRole("dialog", { name: "AI 방 삭제" });
    await userEvent.click(within(dialog).getByRole("button", { name: "삭제" }));
    await expect(canvas.queryByText("주말 여행 방")).toBeNull();
  },
};

export const RemoveFails: Story = {
  name: "삭제에 실패하면 유지된다",
  args: { spaces: sampleSpaces, failRemove: "Failed to fetch" },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "주말 여행 방 삭제" }));
    const dialog = await screen.findByRole("dialog", { name: "AI 방 삭제" });
    await userEvent.click(within(dialog).getByRole("button", { name: "삭제" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("서버에 연결할 수 없어요");
    await expect(canvas.getByRole("link", { name: "주말 여행 방" })).toBeVisible();
  },
};

export const LoadFailedRetry: Story = {
  name: "목록을 불러오지 못했다 → 다시 시도",
  args: { spaces: sampleSpaces, failHomeOnce: true },
  play: async ({ canvas, userEvent }) => {
    await expect(
      await canvas.findByRole("heading", { name: "목록을 불러오지 못했어요" }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "다시 시도" }));
    await expect(await canvas.findByText("주말 여행 방")).toBeVisible();
  },
};

export const ManySpaces: Story = {
  name: "개수가 많다 → 더 보기와 종류 선택",
  args: { spaces: manySpaces },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "4개 더 보기" }));
    await expect(canvas.getByRole("link", { name: "내 AI 방 만들기" })).toBeVisible();
    await userEvent.click(canvas.getByRole("radio", { name: "포럼" }));
    await expect(canvas.queryByText("AI 방 2")).toBeNull();
    await expect(canvas.getByText("토론 1")).toBeVisible();
  },
};

export const OwnPc: Story = {
  name: "내 PC의 AI에게 요청한다",
  args: { pc: readyPc },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "무엇을 도와드릴까요?" }),
    ).toBeVisible();
    await expect(canvas.getByText("클로드, 코덱스 준비됨")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "이용 방법" })).toBeNull();
  },
};

export const OwnPcSignedOut: Story = {
  name: "내 PC의 AI 하나가 로그아웃됐다",
  args: { pc: signedOutPc, spaces: [] },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "클로드 연결하기" }));
    await expect(await canvas.findByText("claude auth login")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "다시 확인" }));
    await expect(await canvas.findByText("클로드, 코덱스 준비됨")).toBeVisible();
  },
};

export const OwnAis: Story = {
  name: "내 AI를 연결하고 새 질문에 함께 부른다",
  args: { pc: readyPc, ais: myAis.slice(0, 1), spaces: [] },
  play: async ({ canvas, userEvent }) => {
    localStorage.clear();
    await userEvent.click(await canvas.findByRole("button", { name: "내 AI" }));
    const dialog = await screen.findByRole("dialog", { name: "내 AI" });
    await userEvent.click(within(dialog).getByRole("button", { name: "새 AI 연결" }));
    await userEvent.click(await screen.findByRole("button", { name: "뮤즈" }));
    await expect(await screen.findByText(/EXAMPLEKEY1234/)).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "완료" }, { timeout: 4000 }));
    const guests = await canvas.findByRole("group", { name: "함께 부를 내 AI" });
    await expect(within(guests).getByRole("button", { name: "뮤즈", pressed: true })).toBeVisible();
    await expect(await canvas.findByText(/앱이 방을 확인할 때 답해요/)).toBeVisible();
    localStorage.clear();
  },
};
