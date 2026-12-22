import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { at } from "../../scenarios/moments";
import { ContributionForm, QuestionForm } from "./QuestionForm";

const issues = at("panel").issue_summaries?.flatMap((summary) => summary.issues) ?? [];

const meta = {
  title: "조합/질문하기",
  component: QuestionForm,
  args: { issues: [], busy: false, onSubmit: fn() },
} satisfies Meta<typeof QuestionForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const WithIssue: Story = {
  name: "쟁점을 골라 질문하기",
  args: { issues },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox", { name: "관련 쟁점" }));
    await userEvent.click(await canvas.findByRole("option", { name: issues[0].title }));
    await userEvent.type(canvas.getByRole("textbox"), "근거가 있나요?{Enter}");
    await expect(args.onSubmit).toHaveBeenCalledWith({
      kind: "deeper_question",
      prompt: "근거가 있나요?",
      issueId: issues[0].id,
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
