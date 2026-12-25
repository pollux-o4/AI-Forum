import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { fakeAccount } from "../../scenarios/fakeAccount";
import { decision } from "../../scenarios/moments";
import type { Analysis } from "../protocol/account";
import { SessionCreatorModal } from "./SessionCreatorModal";

const meta = {
  title: "조합/새로 시작",
  component: SessionCreatorModal,
  tags: ["!autodocs"],
  args: {
    first: { topic: "원격 근무는 계속될까?" },
    account: fakeAccount({}),
    onAnalyze: fn(async (): Promise<Analysis | null> => null),
    onOpenPlans: fn(),
    busy: false,
    onClose: fn(),
    onCreate: fn(async () => {}),
  },
} satisfies Meta<typeof SessionCreatorModal>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const EmptyTopic: Story = {
  name: "주제가 비어 있음",
  args: { first: { topic: "" } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "토론 시작" })).toBeDisabled();
  },
};
export const Busy: Story = { name: "만드는 중", args: { busy: true } };
export const FailedKeepsInput: Story = {
  name: "실패해도 적은 주제가 남는다",
  args: { onCreate: fn(async () => {}) },
  play: async ({ args, canvas, userEvent }) => {
    const topic = canvas.getByLabelText("무엇을 이야기해 볼까요?");
    await userEvent.click(canvas.getByRole("button", { name: "토론 시작" }));
    await expect(args.onCreate).toHaveBeenCalledOnce();
    await expect(args.onClose).not.toHaveBeenCalled();
    await expect(topic).toHaveValue("원격 근무는 계속될까?");
  },
};
export const Quick: Story = {
  name: "핵심만 빠르게",
  args: {
    account: fakeAccount({ credits: 7 }),
    first: { topic: "이사를 갈까?" },
    onAnalyze: fn(async () => ({ id: "a", decision, created_at: "2026-12-01T00:00:00Z" })),
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "분석하기" }));
    await expect(args.onAnalyze).toHaveBeenCalledWith("이사를 갈까?");
    await expect(await canvas.findByText("추천이 바뀌는 조건")).toBeInTheDocument();
  },
};
export const Thinking: Story = {
  name: "분석하는 중",
  args: { account: fakeAccount({ credits: 7 }), busy: true },
};
