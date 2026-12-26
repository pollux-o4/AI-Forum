import type { Meta, StoryObj } from "@storybook/react-vite";
import { ReadMore } from "./ReadMore";

const meta = {
  title: "방/자세히",
  component: ReadMore,
  args: {
    onRead: async () => ({ from: "a1", body: "KTX 서울 출발 08:01 열차가 가장 무난합니다." }),
  },
} satisfies Meta<typeof ReadMore>;
export default meta;
type Story = StoryObj<typeof meta>;

// 누르면 펼쳐지는 것은 이 부품을 쓰는 "AI 발언 한 줄"이 확인한다.
export const Folded: Story = { name: "접혀 있음" };
