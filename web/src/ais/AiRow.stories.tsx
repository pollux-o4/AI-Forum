import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { AiRow } from "./AiRow";

const meta = {
  title: "내 AI/AI 한 줄",
  component: AiRow,
  args: { name: "피클", note: "최근 접속: 12분 전", onPick: fn() },
  decorators: [
    (Story) => (
      <ul>
        <Story />
      </ul>
    ),
  ],
} satisfies Meta<typeof AiRow>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const LongName: Story = {
  name: "긴 이름",
  args: { name: "부모님댁거실태블릿에사는아주긴이름의AI" },
};
export const Unavailable: Story = {
  name: "부를 수 없음",
  args: { disabled: true, note: "클로드 로그인이 만료됐어요. PC에서 다시 로그인해 주세요." },
};
