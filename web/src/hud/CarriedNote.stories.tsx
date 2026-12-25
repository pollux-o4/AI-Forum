import type { Meta, StoryObj } from "@storybook/react-vite";
import { CarriedNote } from "./CarriedNote";

const meta = {
  title: "부품/이어받은 것",
  component: CarriedNote,
  args: {
    carried: {
      session_id: "past",
      topic: "원격 근무를 계속할까?",
      chosen: "부분 전환",
      outcome: "비용이 예상보다 많이 들었어요",
      points: [],
    },
  },
} satisfies Meta<typeof CarriedNote>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "추천안과 실행 결과" };
