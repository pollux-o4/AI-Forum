import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { fakeAccount } from "../../scenarios/fakeAccount";
import { decision, presets } from "../../scenarios/moments";
import type { Analysis } from "../protocol/account";
import { renderVenuePreview } from "../stage/preview";
import { SessionCreatorModal } from "./SessionCreatorModal";

const meta = {
  title: "조합/새로 시작",
  component: SessionCreatorModal,
  tags: ["!autodocs"],
  args: {
    presets,
    account: fakeAccount({}),
    analyses: [],
    onAnalyze: fn(async (): Promise<Analysis | null> => null),
    onOpenPlans: fn(),
    busy: false,
    renderPreview: async (venue) => renderVenuePreview(venue),
    onClose: fn(),
    onCreate: fn(async () => true),
  },
} satisfies Meta<typeof SessionCreatorModal>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const NoPresets: Story = {
  name: "추천 주제가 없음",
  args: { presets: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "포럼 만들기" })).toBeDisabled();
  },
};
export const Busy: Story = { name: "만드는 중", args: { busy: true } };
export const FailedKeepsInput: Story = {
  name: "실패해도 적은 주제가 남는다",
  args: { onCreate: fn(async () => false) },
  play: async ({ args, canvas, userEvent }) => {
    const topic = canvas.getByLabelText("토론 주제");
    await userEvent.clear(topic);
    await userEvent.type(topic, "원격 근무는 계속될까?");
    await userEvent.click(canvas.getByRole("button", { name: "포럼 만들기" }));
    await expect(args.onCreate).toHaveBeenCalledOnce();
    await expect(args.onClose).not.toHaveBeenCalled();
    await expect(topic).toHaveValue("원격 근무는 계속될까?");
  },
};
export const Quick: Story = {
  name: "핵심만 빠르게",
  args: {
    account: fakeAccount({ credits: 7 }),
    onAnalyze: fn(async () => ({ id: "a", decision, created_at: "2026-12-01T00:00:00Z" })),
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox"), "이사를 갈까?");
    await userEvent.click(canvas.getByRole("button", { name: "분석하기" }));
    await expect(args.onAnalyze).toHaveBeenCalledWith("이사를 갈까?");
    await expect(await canvas.findByText("추천이 바뀌는 조건")).toBeInTheDocument();
  },
};
export const Thinking: Story = {
  name: "분석하는 중",
  args: { account: fakeAccount({ credits: 7 }), busy: true },
};
