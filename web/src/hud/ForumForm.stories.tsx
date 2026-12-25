import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { presets } from "../../scenarios/moments";
import { renderVenuePreview } from "../stage/preview";
import { ForumForm, useForumDraft } from "./ForumForm";

function Form({ hosted }: { hosted: boolean }) {
  const draft = useForumDraft(hosted);
  return (
    <ForumForm
      draft={draft}
      presets={presets}
      hosted={hosted}
      renderPreview={async (venue) => renderVenuePreview(venue)}
      onSubmit={fn()}
    />
  );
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
    await expect(canvas.getByText(/실제 분석이 아닙니다/)).toBeVisible();
  },
};
export const OwnTopic: Story = {
  name: "추천 주제를 고른 뒤 고쳐 쓰면 연사도 새로 모인다",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: presets[0].title }));
    await expect(canvas.getByText(/^연사 \d+명$/)).toBeVisible();
    await userEvent.type(canvas.getByLabelText("무엇을 이야기해 볼까요?"), " 다르게");
    await expect(canvas.getByText("연사 고르기")).toBeVisible();
  },
};
export const DemoOnly: Story = { name: "예시 대본만 가능", args: { hosted: false } };
