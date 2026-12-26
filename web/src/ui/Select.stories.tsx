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
    label: "반론 대상",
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

export const Pick: Story = {
  name: "눌러서 선택",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.click(await canvas.findByRole("option", { name: "강태윤에게" }));
    await expect(args.onChange).toHaveBeenCalledWith("kang");
    await expect(canvas.getByRole("combobox")).toHaveTextContent("강태윤에게");
  },
};
export const Resized: Story = {
  name: "화면 크기가 바뀌어도 열린 채 따라감",
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const trigger = canvas.getByRole("combobox");
    await userEvent.click(trigger);
    const option = await canvas.findByRole("option", { name: "강태윤에게" });
    canvasElement.style.paddingTop = "120px";
    window.dispatchEvent(new Event("resize"));
    await waitFor(() =>
      expect(canvas.getByRole("listbox").offsetTop).toBeGreaterThan(
        trigger.getBoundingClientRect().bottom,
      ),
    );
    await userEvent.click(option);
    await expect(args.onChange).toHaveBeenCalledWith("kang");
  },
};
export const Keyboard: Story = {
  name: "키보드로 선택",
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
          "부모님 모시고 가는 첫 해외여행, 모든 일정이 정해진 패키지가 좋을까 우리끼리 천천히 다니는 자유여행이 좋을까?",
      },
      { id: "min", label: "짧은 주제" },
    ],
  },
};
