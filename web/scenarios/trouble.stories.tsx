import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { ForumScenario } from "./ForumScenario";

const meta = {
  title: "상황/문제",
  component: ForumScenario,
  parameters: { layout: "fullscreen", controls: { disable: true } },
  tags: ["!autodocs"],
} satisfies Meta<typeof ForumScenario>;
export default meta;
type Story = StoryObj<typeof meta>;

const LONG =
  "부모님 모시고 가는 첫 해외여행, 모든 일정이 정해진 패키지가 좋을까 우리끼리 천천히 다니는 자유여행이 좋을까? ";

export const Offline: Story = {
  name: "연결이 끊겼을 때",
  args: { offline: true },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("다시 연결하는 중")).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "다음 발언" })).toBeEnabled();
  },
};
export const OfflineNextTurn: Story = {
  name: "연결이 끊겼을 때 → 다음 발언을 누르면",
  args: { offline: true, failing: { stepSession: "Failed to fetch" } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "다음 발언" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("서버에 연결할 수 없습니다");
    await expect(canvas.getByRole("button", { name: "다음 발언" })).toBeEnabled();
  },
};
export const Loading: Story = { name: "불러오는 중", args: { waiting: ["getBoot"] } };
export const LongEverything: Story = {
  name: "글이 아주 길 때",
  args: {
    adjust: (snapshot) => ({
      ...snapshot,
      session: { ...snapshot.session, topic: LONG.repeat(2).trim() },
      stage_events: snapshot.stage_events?.map((event) => ({ ...event, body: LONG.repeat(12) })),
      qa_items: snapshot.qa_items?.map((item) => ({
        ...item,
        prompt: LONG.repeat(3),
        upvotes: 12_345,
      })),
    }),
  },
};
