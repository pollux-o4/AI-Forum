import type { Meta, StoryObj } from "@storybook/react-vite";
import { Guide } from "./Guide";

const meta = {
  title: "부품/진행 순서",
  component: Guide,
  args: {
    steps: [
      { title: "발표", body: "연사가 차례로 의견과 근거를 말해요." },
      { title: "토론", body: "서로 반론하며 의견을 좁혀요." },
    ],
  },
} satisfies Meta<typeof Guide>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
