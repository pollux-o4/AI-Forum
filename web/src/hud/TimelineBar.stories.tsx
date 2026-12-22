import type { Meta, StoryObj } from "@storybook/react-vite";
import { at, events } from "../../scenarios/moments";
import { TimelineBar } from "./TimelineBar";

const { blueprint } = at("opening").session;

const meta = {
  title: "조합/진행 단계",
  component: TimelineBar,
  args: { blueprint, currentPhaseIndex: 1, events: events.slice(0, 3) },
} satisfies Meta<typeof TimelineBar>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Middle: Story = { name: "진행 중" };
export const Start: Story = { name: "시작 전", args: { currentPhaseIndex: 0, events: [] } };
export const Finished: Story = {
  name: "모두 마침",
  args: { currentPhaseIndex: Number.MAX_SAFE_INTEGER, events },
};
export const ManyPhases: Story = {
  name: "순서가 많아짐",
  args: {
    blueprint: {
      ...blueprint,
      phases: [...blueprint.phases, ...blueprint.phases].map((phase, index) => ({
        ...phase,
        id: `phase-${index}`,
      })),
    },
    currentPhaseIndex: 5,
  },
};
