import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { QuickAnalysisForm } from "./QuickAnalysisForm";

const meta = {
  title: "조합/빠른 분석",
  component: QuickAnalysisForm,
  args: {
    topic: "",
    hosted: true,
    onTopicChange: fn(),
    onSubmit: fn(),
  },
} satisfies Meta<typeof QuickAnalysisForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const NoModels: Story = { name: "AI가 연결되지 않음", args: { hosted: false } };
