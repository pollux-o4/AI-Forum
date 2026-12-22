import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ComponentProps, useState } from "react";
import { expect, fn } from "storybook/test";
import { Segmented } from "./Segmented";

function Stateful(props: ComponentProps<typeof Segmented>) {
  const [value, setValue] = useState(props.value);
  return (
    <Segmented
      {...props}
      value={value}
      onChange={(id) => {
        setValue(id);
        props.onChange(id);
      }}
    />
  );
}

const meta = {
  title: "부품/구간 버튼",
  component: Segmented,
  render: Stateful,
  args: {
    label: "질문 종류",
    options: [
      { id: "counter", label: "다른 의견" },
      { id: "deeper", label: "더 깊은 질문" },
      { id: "follow", label: "이어지는 질문" },
    ],
    value: "counter",
    onChange: fn(),
  },
} satisfies Meta<typeof Segmented>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const Two: Story = {
  name: "두 개",
  args: {
    options: [
      { id: "counter", label: "직접 발언" },
      { id: "deeper", label: "쟁점 던지기" },
    ],
  },
};
export const Keyboard: Story = {
  name: "방향키로 고르기",
  play: async ({ canvas, userEvent }) => {
    canvas.getByRole("radio", { name: "다른 의견" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(canvas.getByRole("radio", { name: "더 깊은 질문" })).toBeChecked();
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
    await expect(canvas.getByRole("radio", { name: "이어지는 질문" })).toHaveFocus();
  },
};
export const Disabled: Story = { name: "쓸 수 없음", args: { disabled: true } };
