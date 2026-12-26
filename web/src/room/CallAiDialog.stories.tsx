import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor } from "storybook/test";
import { myAis, signedOutPc } from "../../scenarios/pcRoom";
import { roomAis, sampleRoomView } from "../../scenarios/roomViews";
import { CallAiDialog } from "./CallAiDialog";

const meta = {
  title: "방/AI 초대 창",
  component: CallAiDialog,
  tags: ["!autodocs"],
  args: {
    pc: [],
    companions: [],
    ais: roomAis,
    busy: false,
    now: Date.now(),
    door: { origin: "https://forum.example", onlyMine: false },
    onBring: fn(async () => ({ ai: { id: "ai-new", name: "피클" }, room: sampleRoomView })),
    onCall: fn(async (name: string) => ({
      ai: { id: "ai-new", name },
      key: "CALLKEY9999",
      room: sampleRoomView,
    })),
    onClose: fn(),
  },
} satisfies Meta<typeof CallAiDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "처음 연결하며 부른다",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "클로드" }));
    await expect(args.onCall).toHaveBeenCalledOnce();
    const goButton = await canvas.findByRole("button", { name: "방으로 이동" });
    await waitFor(() => expect(goButton).toBeVisible());
  },
};

export const Known: Story = {
  name: "연결해 둔 AI는 한 번 눌러 부른다",
  args: { companions: myAis, pc: signedOutPc },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /피클/ }));
    await expect(args.onBring).toHaveBeenCalledWith(myAis[0].id);
    await waitFor(() => expect(args.onClose).toHaveBeenCalled());
  },
};

export const AlreadyHere: Story = {
  name: "이미 방에 있는 AI는 목록에 없다",
  args: { companions: myAis, ais: [{ ...roomAis[0], companion: myAis[0].id }] },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: /피클/ })).toBeNull();
    await expect(canvas.getByRole("button", { name: /뮤즈/ })).toBeInTheDocument();
  },
};

export const Busy: Story = { name: "호출 중", args: { busy: true } };

export const FromThisPc: Story = {
  name: "이 PC의 AI는 고르면 바로 들어온다",
  args: { pc: signedOutPc },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole("button", { name: /클로드 로그인이 만료/ })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: /^코덱스/ }));
    await expect(args.onCall).toHaveBeenCalledWith("코덱스", "pc-codex");
    await waitFor(() => expect(args.onClose).toHaveBeenCalled());
  },
};
