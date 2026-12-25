import type { Meta, StoryObj } from "@storybook/react-vite";
import { Icon } from "./Icon";

const NAMES = [
  "bookmark",
  "check",
  "chevron",
  "close",
  "document",
  "flame",
  "guest",
  "next",
  "panel",
  "pause",
  "people",
  "play",
  "plus",
  "present",
  "sliders",
  "trash",
] as const;

const meta = {
  title: "부품/아이콘",
  component: Icon,
  args: { name: "bookmark", size: 24 },
  argTypes: { name: { control: "select", options: NAMES } },
} satisfies Meta<typeof Icon>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Filled: Story = { name: "채움", args: { filled: true } };
export const All: Story = {
  name: "모두",
  render: () => (
    <ul style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
      {NAMES.map((name) => (
        <li key={name} style={{ display: "grid", justifyItems: "center", gap: 8 }}>
          <Icon name={name} size={24} />
          <span className="hint">{name}</span>
        </li>
      ))}
    </ul>
  ),
};
