import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { manySpaces, sampleSpaces } from "../../scenarios/fakeHome";
import { SpaceList } from "./SpaceList";

const NOW = Date.parse("2026-12-25T09:00:00Z");

const meta = {
  title: "로비/SpaceList",
  component: SpaceList,
  args: {
    now: NOW,
    hrefOf: ({ kind, id }) =>
      kind === "forum" ? `/session/${id}` : kind === "room" ? `/room/${id}` : undefined,
    newRoomHref: "/room",
    onOpen: fn(),
    onRemove: fn(),
  },
} satisfies Meta<typeof SpaceList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  name: "비어 있음",
  args: { spaces: [] },
};

export const Mixed: Story = {
  name: "포럼·방·분석",
  args: { spaces: sampleSpaces },
};

export const Many: Story = {
  name: "개수가 많음",
  args: { spaces: manySpaces },
};
