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
    bookmarkedIds: new Set<string>(),
    replayEventId: null,
    onSelectReplay: fn(),
    onToggleBookmark: fn(),
  },
} satisfies Meta<typeof TranscriptList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "기본",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: "북마크" })[0]);
    await expect(args.onToggleBookmark).toHaveBeenCalledWith(shown[0].id);
    await expect(args.onSelectReplay).not.toHaveBeenCalled();
  },
};
export const Empty: Story = { name: "비어 있음", args: { events: [] } };
export const Marked: Story = {
  name: "북마크와 다시 보기",
  args: { bookmarkedIds: new Set([shown[0].id]), replayEventId: shown[1].id },
};
