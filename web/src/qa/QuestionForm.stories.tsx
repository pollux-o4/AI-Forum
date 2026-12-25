import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { ContributionForm, QuestionForm } from "./QuestionForm";

const meta = {
  title: "조합/질문하기",
  component: QuestionForm,
  args: { busy: false, onSubmit: fn() },
} satisfies Meta<typeof QuestionForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const Disagree: Story = {
  name: "다른 의견 남기기",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("radio", { name: "다른 의견" }));
    await userEvent.type(canvas.getByRole("textbox"), "돈이 전부는 아니에요{Enter}");
    await expect(args.onSubmit).toHaveBeenCalledWith({
      kind: "counter_opinion",
      prompt: "돈이 전부는 아니에요",
    });
  },
};
const onAdd = fn();
export const Contribute: Story = {
  name: "의견 보태기",
  render: () => <ContributionForm busy={false} onAdd={onAdd} />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "대안" }));
    await userEvent.type(canvas.getByRole("textbox"), "단계별 전환{Enter}");
    await expect(onAdd).toHaveBeenCalledWith({ kind: "alternative", body: "단계별 전환" });
  },
};
