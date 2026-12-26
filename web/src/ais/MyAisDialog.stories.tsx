import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { myAis } from "../../scenarios/pcRoom";
import { MyAisDialog } from "./MyAisDialog";

const [pickle, muse] = myAis;

const meta = {
  title: "내 AI/내 AI 창",
  component: MyAisDialog,
  tags: ["!autodocs"],
  args: {
    ais: myAis,
    busy: false,
    now: Date.now(),
    door: { origin: "https://forum.example", onlyMine: false },
    onConnect: fn(async () => ({ ai: muse, key: "EXAMPLEKEY1234" })),
    onRenew: fn(async () => ({ ai: { ...pickle, seen_at: undefined }, key: "RENEWEDKEY5678" })),
    onDisconnect: fn(async () => true),
    onRefresh: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof MyAisDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

export const List: Story = { name: "연결해 둔 AI" };

export const First: Story = {
  name: "처음 연결한다",
  args: { ais: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "새 AI 연결" })).toBeInTheDocument();
  },
};

export const One: Story = {
  name: "AI 하나의 상태",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /피클/ }));
    await expect(canvas.getByText(/방 2개에 참여 중/)).toBeInTheDocument();
    // 누른 단추가 사라져도 초점은 창 안에 남는다.
    await expect(canvas.getByRole("dialog", { name: "피클" })).toHaveFocus();
  },
};

export const Renew: Story = {
  name: "문장을 다시 받는다",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /피클/ }));
    await userEvent.click(canvas.getByRole("button", { name: "연결 문장 다시 받기" }));
    await expect(await canvas.findByText(/RENEWEDKEY5678/)).toBeInTheDocument();
  },
};

export const Disconnect: Story = {
  name: "끊기 전에 무엇이 바뀌는지 알린다",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /피클/ }));
    await userEvent.click(canvas.getByRole("button", { name: "연결 끊기" }));
    await expect(args.onDisconnect).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "연결 끊기" }));
    await expect(args.onDisconnect).toHaveBeenCalledWith(pickle.id);
    await expect(await canvas.findByRole("heading", { name: "내 AI" })).toBeInTheDocument();
  },
};
