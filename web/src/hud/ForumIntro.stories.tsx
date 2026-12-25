import type { Meta, StoryObj } from "@storybook/react-vite";
import { at } from "../../scenarios/moments";
import { ForumIntro } from "./ForumIntro";

const meta = {
  title: "조합/진행 안내",
  component: ForumIntro,
  args: { blueprint: at("draft").session.blueprint },
} satisfies Meta<typeof ForumIntro>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "처음 여는 포럼" };
export const FollowUp: Story = {
  name: "이어서 여는 포럼",
  args: {
    carried: {
      session_id: "past",
      topic: "원격 근무를 계속할까?",
      chosen: "부분 전환",
      outcome: "비용이 예상보다 많이 들었어요",
      points: [],
    },
  },
};
