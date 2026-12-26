import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { muse, opinionVoice } from "../../scenarios/roomViews";
import { VoiceLine } from "./VoiceLine";

const meta = {
  title: "방/AI 발언 한 줄",
  component: VoiceLine,
  args: {
    name: muse.name,
    gist: opinionVoice.gist,
    onRead: fn(async () => ({
      from: muse.id,
      body: "KTX 서울 출발 08:01 열차가 가장 무난합니다.",
    })),
  },
} satisfies Meta<typeof VoiceLine>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithMore: Story = {
  name: "자세히 보기",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "자세히 보기" }));
    await expect(args.onRead).toHaveBeenCalledOnce();
    await expect(await canvas.findByText(/KTX 서울 출발/)).toBeVisible();
  },
};

export const ShortOnly: Story = {
  name: "한 줄만",
  args: { onRead: undefined },
};
