import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { signedOutPc } from "../../scenarios/pcRoom";
import { PcFix } from "./PcFix";

const meta = {
  title: "로비/AI 연결하기",
  component: PcFix,
  args: { stuck: signedOutPc.slice(0, 1), busy: false, onCheck: fn() },
} satisfies Meta<typeof PcFix>;
export default meta;

export const SignedOut: StoryObj<typeof meta> = { name: "로그인이 만료됨" };
