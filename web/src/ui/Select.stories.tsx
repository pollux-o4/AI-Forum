import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ComponentProps, useState } from "react";
import { expect, fn, waitFor } from "storybook/test";
import { Select } from "./Select";

function Stateful(props: ComponentProps<typeof Select>) {
  const [value, setValue] = useState(props.value);
  return (
    <Select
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
  title: "부품/선택 메뉴",
  component: Select,
  render: Stateful,
  args: {
    label: "반론할 상대",
    className: "w-full",
    options: [
      { id: "han", label: "한지우에게" },
      { id: "min", label: "민채린에게" },
      { id: "kang", label: "강태윤에게" },
    ],
    value: "han",
    onChange: fn(),
  },
} satisfies Meta<typeof Select>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = { name: "닫힘" };
export const Open: Story = {
  name: "펼침",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox"));
    const menu = await canvas.findByRole("listbox");
    await waitFor(() => expect(menu).toBeVisible());
  },
};
export const Pick: Story = {
  name: "눌러서 고르기",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.click(await canvas.findByRole("option", { name: "강태윤에게" }));
    await expect(args.onChange).toHaveBeenCalledWith("kang");
    await expect(canvas.getByRole("combobox")).toHaveTextContent("강태윤에게");
  },
};
export const Keyboard: Story = {
  name: "키보드로 고르기",
  play: async ({ canvas, userEvent }) => {
    const trigger = canvas.getByRole("combobox");
    trigger.focus();
    await userEvent.keyboard("{ArrowDown}");
    await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "true"));
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect(trigger).toHaveTextContent("민채린에게");
    await waitFor(() => expect(trigger).toHaveAttribute("aria-expanded", "false"));
  },
};
export const LongText: Story = {
  name: "긴 글",
  args: {
    options: [
      {
        id: "han",
        label:
          "기존 SaaS 고객이 전환 비용을 감수하고 1인 AI 스타트업으로 이동할 결정적 계기는 무엇이며 그 비용은 누가 부담하는가?",
      },
      { id: "min", label: "짧은 주제" },
    ],
  },
};
