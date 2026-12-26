import type { Meta, StoryObj } from "@storybook/react-vite";
import { pcReport } from "../../scenarios/pcRoom";
import { ResultFiles } from "./ResultFiles";

const meta = {
  title: "방/결과 파일",
  component: ResultFiles,
  args: { names: ["수원 1박 2일 일정표.md"], onRead: async () => pcReport, hrefOf: () => "#file" },
} satisfies Meta<typeof ResultFiles>;
export default meta;
type Story = StoryObj<typeof meta>;

export const One: Story = { name: "하나" };
export const LongNames: Story = {
  name: "이름이 긴 파일 여럿",
  args: { names: [`${"아주긴이름".repeat(12)}.md`, "예산.csv"] },
};
