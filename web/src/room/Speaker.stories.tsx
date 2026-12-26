import type { Meta, StoryObj } from "@storybook/react-vite";
import { Speaker } from "./Speaker";

const meta = {
  title: "방/말하는 이",
  component: Speaker,
  args: { name: "꼼꼼한 코덱스", children: "수원 화성행궁이 가장 편해요." },
} satisfies Meta<typeof Speaker>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Saying: Story = { name: "말했다" };

export const LongName: Story = {
  name: "이름이 길어도 상태가 밀리지 않는다",
  args: {
    name: "아주 길고 긴 이름을 가진 인공지능 비서 ".repeat(5),
    aside: "작업 중",
    writing: true,
  },
};
