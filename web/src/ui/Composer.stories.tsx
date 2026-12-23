import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { Composer } from "./Composer";

const meta = {
  title: "부품/한 줄 입력",
  component: Composer,
  args: {
    label: "질문 내용",
    placeholder: "궁금한 점이나 다른 생각",
    submitLabel: "등록",
    onSubmit: fn(),
  },
} satisfies Meta<typeof Composer>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  name: "비어 있음",
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "등록" })).toBeDisabled();
  },
};
export const Typed: Story = {
  name: "적는 중",
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox"), "전환 비용은 누가 내나요?");
    await expect(canvas.getByRole("button", { name: "등록" })).toBeEnabled();
  },
};
export const Sent: Story = {
  name: "보내면 비워진다",
  play: async ({ args, canvas, userEvent }) => {
    const input = canvas.getByRole("textbox");
    await userEvent.type(input, "  전환 비용은?  {Enter}");
    await expect(args.onSubmit).toHaveBeenCalledWith("전환 비용은?");
    await expect(input).toHaveValue("");
  },
};
export const Failed: Story = {
  name: "실패하면 글이 남는다",
  args: { onSubmit: fn(async () => false) },
  play: async ({ args, canvas, userEvent }) => {
    const input = canvas.getByRole("textbox");
    await userEvent.type(input, "전환 비용은?{Enter}");
    await expect(args.onSubmit).toHaveBeenCalledOnce();
    await expect(input).toHaveValue("전환 비용은?");
  },
};
export const Busy: Story = {
  name: "보내는 중에는 글이 남는다",
  args: { busy: true },
  play: async ({ args, canvas, userEvent }) => {
    const input = canvas.getByRole("textbox");
    await userEvent.type(input, "기다리는 질문{Enter}");
    await expect(args.onSubmit).not.toHaveBeenCalled();
    await expect(input).toHaveValue("기다리는 질문");
  },
};
export const Disabled: Story = { name: "쓸 수 없음", args: { disabled: true } };
