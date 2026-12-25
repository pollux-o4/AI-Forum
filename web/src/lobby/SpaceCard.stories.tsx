import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { sampleSpaces } from "../../scenarios/fakeHome";
import { SpaceCard } from "./SpaceCard";

const NOW = Date.parse("2026-12-25T09:00:00Z");

const meta = {
  title: "로비/SpaceCard",
  component: SpaceCard,
  decorators: [
    (Story) => (
      <ul className="max-w-sm">
        <Story />
      </ul>
    ),
  ],
  args: {
    now: NOW,
    onOpen: fn(),
    onRemove: fn(),
  },
} satisfies Meta<typeof SpaceCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WaitingRoom: Story = {
  name: "내 답을 기다리는 AI 방",
  args: { space: sampleSpaces[0], href: "/room/room-trip" },
};

export const RunningForum: Story = {
  name: "진행 중인 포럼",
  args: { space: sampleSpaces[1], href: "/session/forum-job" },
};

export const Analysis: Story = {
  name: "빠른 분석",
  args: { space: sampleSpaces[2] },
};
