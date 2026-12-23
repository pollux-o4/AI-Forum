import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor } from "storybook/test";
import { fakeAccount } from "../../scenarios/fakeAccount";
import { PlanDialog } from "./PlanDialog";

const meta = {
  title: "조합/이용권",
  component: PlanDialog,
  tags: ["!autodocs"],
  args: {
    account: fakeAccount({ credits: 7 }),
    blocked: false,
    mcpUrl: "https://forum.example/mcp",
    busy: false,
    onClose: fn(),
    onBuy: fn(),
    onManage: fn(),
    onMakeKey: fn(async () => "EXAMPLEKEY7Q2M"),
    onRestore: fn(async () => true),
    onSignOut: fn(),
  },
} satisfies Meta<typeof PlanDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "결제를 열기 전",
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: /구독/ })).toBeNull();
    await expect(canvas.getByText(/유료 이용권은 준비 중/)).toBeInTheDocument();
  },
};
export const Spent: Story = {
  name: "이용량을 다 썼을 때",
  args: { account: fakeAccount({ credits: 0, canBuy: true }), blocked: true },
  play: async ({ args, canvas, userEvent }) => {
    await waitFor(() => expect(canvas.getByText("계속되는 것")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Pro 구독" }));
    await expect(args.onBuy).toHaveBeenCalledWith("pro");
  },
};
export const Subscribed: Story = {
  name: "구독 중",
  args: { account: fakeAccount({ credits: 143, canBuy: true, on: "pro" }) },
};
export const MovingDevice: Story = {
  name: "다른 기기로 옮기기",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText("다른 기기에서 이어 쓰기"));
    await userEvent.click(canvas.getByRole("button", { name: "계정 열쇠 만들기" }));
    const key = await canvas.findByText("EXAMPLEKEY7Q2M");
    await waitFor(() => expect(key).toBeVisible());
  },
};
export const NoHostedAi: Story = {
  name: "AI가 연결되지 않은 서버",
  args: { account: fakeAccount({}) },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText("이번 달 남은 이용량")).toBeNull();
    await expect(canvas.getByText("https://forum.example/mcp")).toBeInTheDocument();
  },
};
