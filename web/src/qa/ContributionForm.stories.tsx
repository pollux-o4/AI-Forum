import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { ContributionForm } from "./ContributionForm";

const meta = {
  title: "조합/의견 추가",
  component: ContributionForm,
  args: { busy: false, onAdd: fn() },
} satisfies Meta<typeof ContributionForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "종류를 골라 등록",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "대안" }));
    await userEvent.type(canvas.getByRole("textbox"), "단계별 전환{Enter}");
    await expect(args.onAdd).toHaveBeenCalledWith({ kind: "alternative", body: "단계별 전환" });
  },
};
