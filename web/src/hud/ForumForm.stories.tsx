import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { ForumForm, useForumDraft } from "./ForumForm";

function Form({ hosted }: { hosted: boolean }) {
  const draft = useForumDraft(hosted, { topic: "이직할까, 남을까" });
  return <ForumForm draft={draft} hosted={hosted} onSubmit={fn()} />;
}

const meta = {
  title: "조합/포럼 정하기",
  component: Form,
  args: { hosted: true },
} satisfies Meta<typeof Form>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "AI 연사",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("radio", { name: "예시 대본" }));
    await expect(canvas.getByText(/실제 분석이 아니에요/)).toBeVisible();
  },
};
export const DemoOnly: Story = { name: "예시 대본만 가능", args: { hosted: false } };
