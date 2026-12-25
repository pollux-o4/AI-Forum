import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent } from "storybook/test";
import { fakeAccount } from "../../scenarios/fakeAccount";
import { DeleteAccountDialog } from "./DeleteAccountDialog";

const kept = { ...fakeAccount({}), kept: true, email: "user@example.com" };

const meta = {
  title: "로비/DeleteAccountDialog",
  component: DeleteAccountDialog,
  args: { account: kept, busy: false, onDelete: fn(), onManage: fn(), onClose: fn() },
} satisfies Meta<typeof DeleteAccountDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Kept: Story = {
  name: "확인해야 삭제할 수 있다",
  play: async ({ args }) => {
    const remove = await screen.findByRole("button", { name: "계정 삭제" });
    await expect(remove).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(remove);
    await expect(args.onDelete).toHaveBeenCalledOnce();
  },
};

export const Unkept: Story = { name: "로그인하지 않은 계정", args: { account: fakeAccount({}) } };

export const Subscribed: Story = {
  name: "구독 중이면 해지 먼저",
  args: {
    account: {
      ...kept,
      allowance: { ...kept.allowance, plan: { ...kept.allowance.plan, id: "pro", name: "Pro" } },
    },
  },
};
