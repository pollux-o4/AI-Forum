import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { events } from "../../scenarios/moments";
import { TranscriptList } from "./TranscriptList";

const shown = events.slice(0, 4);

const meta = {
  title: "조합/발언 기록",
  component: TranscriptList,
  args: {
    events: shown,
    speakerName: () => "서도현",
    replayEventId: null,
    onSelectReplay: fn(),
  },
} satisfies Meta<typeof TranscriptList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "누르면 다시 본다",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getAllByRole("button")[0]);
    await expect(args.onSelectReplay).toHaveBeenCalledWith(shown[0].id);
  },
};
export const Empty: Story = { name: "비어 있음", args: { events: [] } };
export const Replaying: Story = { name: "다시 보는 중", args: { replayEventId: shown[1].id } };
