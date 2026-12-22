import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn } from "storybook/test";
import { DEFAULT_PARTICIPANTS, LineupEditor } from "./LineupEditor";

const meta = {
  title: "조합/참여자 고르기",
  component: LineupEditor,
  render: function Stateful(props) {
    const [participants, setParticipants] = useState([...props.participants]);
    return <LineupEditor participants={participants} onChange={setParticipants} />;
  },
  args: { participants: DEFAULT_PARTICIPANTS, onChange: fn() },
} satisfies Meta<typeof LineupEditor>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const Empty: Story = { name: "아무도 없음", args: { participants: [] } };
export const AddAndRemove: Story = {
  name: "더하고 빼기",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "참여자 추가" }));
    await expect(canvas.getAllByRole("textbox", { name: "이름" })).toHaveLength(3);
    await userEvent.click(canvas.getByRole("button", { name: "박도윤 빼기" }));
    await expect(canvas.queryByDisplayValue("박도윤")).toBeNull();
  },
};
