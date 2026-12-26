import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { talkShared } from "../../scenarios/pcRoom";
import type { RoomView } from "../protocol/room";
import { AskThread } from "./AskThread";

const last = ({ asks, ais, names }: RoomView) => ({ ask: asks[asks.length - 1], ais, names });

const meta = {
  title: "방/말 하나",
  component: AskThread,
  decorators: [
    (Story) => (
      <ol>
        <Story />
      </ol>
    ),
  ],
  args: {
    ...last(talkShared),
    waits: [],
    busy: false,
    now: Date.now(),
    onAct: fn(async () => true),
    onRead: fn(async () => null),
    fileHref: () => "#file",
  },
} satisfies Meta<typeof AskThread>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Called: Story = {
  name: "부른 이름이 보낸 말에 그대로 남는다",
  play: async ({ canvas }) => {
    await expect(canvas.getByText("@피클")).toBeVisible();
  },
};
