import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { at } from "../../scenarios/moments";
import { TopBar } from "./TopBar";

const { session } = at("opening");

const meta = {
  title: "조합/머리글",
  component: TopBar,
  parameters: { layout: "fullscreen" },
  args: {
    creditsLeft: 7,
    onOpenPlans: fn(),
    sessions: [session, { ...session, id: "other", topic: "오픈소스 AI는 독점을 막을 수 있는가?" }],
    activeSessionId: session.id,
    onSelectSession: fn(),
    onOpenCreator: fn(),
    onApproachCreator: fn(),
  },
} satisfies Meta<typeof TopBar>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "기본",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "새로 시작" }));
    await expect(args.onOpenCreator).toHaveBeenCalledOnce();
  },
};
export const Empty: Story = {
  name: "포럼이 없음",
  args: { sessions: [], activeSessionId: null },
};
export const Reconnecting: Story = {
  name: "다시 연결하는 중",
  args: { syncNotice: "다시 연결하는 중" },
};
export const WithProceedings: Story = {
  name: "회의록이 나옴",
  args: { onOpenProceedings: fn() },
};
