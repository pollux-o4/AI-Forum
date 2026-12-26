import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { pcReport } from "../../scenarios/pcRoom";
import { FileDialog } from "./FileDialog";

const meta = {
  title: "방/결과 문서 창",
  component: FileDialog,
  tags: ["!autodocs"],
  args: {
    name: "수원 1박 2일 일정표.md",
    index: 0,
    href: "#file",
    onRead: async () => pcReport,
    onClose: fn(),
  },
} satisfies Meta<typeof FileDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Document: Story = { name: "마크다운 문서" };
export const Plain: Story = {
  name: "표 자료",
  args: {
    name: "예산.csv",
    onRead: async () => ({
      from: "a1",
      files: [{ name: "예산.csv", content: "항목,금액\n숙소,180000\n식비,120000" }],
    }),
  },
};
