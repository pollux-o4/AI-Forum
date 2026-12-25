import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor } from "storybook/test";
import { Dialog } from "./Dialog";

const meta = {
  title: "조합/창",
  component: Dialog,
  tags: ["!autodocs"],
  args: {
    title: "새 포럼",
    children: <p>창에 담긴 내용</p>,
    onClose: fn(),
  },
} satisfies Meta<typeof Dialog>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const WithActions: Story = {
  name: "머리말과 동작",
  args: {
    eyebrow: "토론 결과",
    actions: (
      <button type="button" className="btn btn-primary">
        파일로 저장
      </button>
    ),
  },
};
export const LongContent: Story = {
  name: "긴 내용",
  args: {
    children: Array.from({ length: 40 }, (_, line) => `${line + 1}번째 줄`).map((line) => (
      <p key={line}>{line}</p>
    )),
    actions: (
      <button type="button" className="btn btn-primary">
        확인
      </button>
    ),
  },
};
export const Dismiss: Story = {
  name: "닫기",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "닫기" }));
    await waitFor(() => expect(args.onClose).toHaveBeenCalledOnce());
  },
};
