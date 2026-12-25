import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { at } from "../../scenarios/moments";
import { forumSpace } from "../protocol/home";
import { TopBar } from "./TopBar";

const session = forumSpace(at("opening").session);

const meta = {
  title: "조합/머리글",
  component: TopBar,
  parameters: { layout: "fullscreen" },
  args: {
    creditsLeft: 7,
    onOpenPlans: fn(),
    sessions: [session, { ...session, id: "other", title: "첫 차를 살까, 필요할 때만 빌려 탈까?" }],
    activeSessionId: session.id,
    onSelectSession: fn(),
    newHref: "/#new",
  },
} satisfies Meta<typeof TopBar>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "기본",
};
export const Empty: Story = {
  name: "포럼이 없음",
  args: { sessions: [], activeSessionId: null },
};
export const Reconnecting: Story = {
  name: "다시 연결하는 중",
  args: { syncNotice: "다시 연결하는 중" },
};
