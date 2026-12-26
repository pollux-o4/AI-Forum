import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { readyPc, signedOutPc } from "../../scenarios/pcRoom";
import { PcStatus } from "./PcStatus";

const meta = {
  title: "로비/PC의 AI 상태",
  component: PcStatus,
  args: { pc: readyPc, busy: false, onCheck: fn() },
  decorators: [
    (Story) => (
      <div className="flex flex-wrap items-center gap-x-1 text-sm text-muted">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PcStatus>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Ready: Story = { name: "모두 준비됨" };
export const Checking: Story = {
  name: "확인하는 중",
  args: { pc: readyPc.map((ai) => ({ ...ai, checking: true })) },
};
export const SignedOut: Story = { name: "하나가 로그아웃됨", args: { pc: signedOutPc } };
export const None: Story = { name: "설치된 것이 없음", args: { pc: [] } };
