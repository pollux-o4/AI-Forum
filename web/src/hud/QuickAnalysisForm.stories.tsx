import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { decision } from "../../scenarios/moments";
import { QuickAnalysisForm } from "./QuickAnalysisForm";

const meta = {
  title: "조합/빠른 분석",
  component: QuickAnalysisForm,
  args: {
    topic: "",
    hosted: true,
    analyses: [],
    onTopicChange: fn(),
    onSubmit: fn(),
    onOpen: fn(),
  },
} satisfies Meta<typeof QuickAnalysisForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const WithHistory: Story = {
  name: "지난 분석이 있음",
  args: { analyses: [{ id: "a", decision, created_at: "2026-12-01T00:00:00Z" }] },
};
export const NoModels: Story = { name: "AI가 연결되지 않음", args: { hosted: false } };
