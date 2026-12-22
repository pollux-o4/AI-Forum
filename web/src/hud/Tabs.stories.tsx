import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ComponentProps, useState } from "react";
import { expect, fn } from "storybook/test";
import { Tabs } from "./Tabs";

function Stateful(props: ComponentProps<typeof Tabs>) {
  const [active, setActive] = useState(props.active);
  return (
    <Tabs {...props} active={active} onChange={setActive}>
      <p className="card">{props.tabs.find((tab) => tab.id === active)?.label} 내용</p>
    </Tabs>
  );
}

const meta = {
  title: "조합/탭",
  component: Tabs,
  render: Stateful,
  args: {
    label: "포럼 도구",
    tabs: [
      { id: "qa", label: "질문" },
      { id: "transcript", label: "발언 기록" },
      { id: "tools", label: "사회자 도구" },
    ],
    active: "qa",
    onChange: fn(),
    children: null,
  },
} satisfies Meta<typeof Tabs>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const Switch: Story = {
  name: "다른 탭 열기",
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "발언 기록" }));
    await expect(canvas.getByRole("tabpanel", { name: "발언 기록" })).toHaveTextContent(
      "발언 기록 내용",
    );
  },
};
