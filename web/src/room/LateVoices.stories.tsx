import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { LateVoices, StillToCome } from "./LateVoices";
import { VoiceLine } from "./VoiceLine";

const meta = {
  title: "방/늦게 온 의견",
  component: LateVoices,
  args: {
    busy: false,
    onReconsider: fn(),
    children: <VoiceLine name="피클" gist="그 주에 강풍 예보가 있어요." />,
  },
} satisfies Meta<typeof LateVoices>;
export default meta;
type Story = StoryObj<typeof meta>;

export const BeforeChoice: Story = {
  name: "고르기 전에는 다시 정리할 수 있다",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "이 의견까지 반영해 다시 정리" }));
    await expect(args.onReconsider).toHaveBeenCalled();
  },
};

export const AfterChoice: Story = {
  name: "고른 뒤에는 읽기만 한다",
  args: { onReconsider: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

export const NotYet: Story = {
  name: "언제 올지 모르면 이름만 말한다",
  render: () => (
    <StillToCome ais={[{ id: "a3", name: "피클", app: "pickle", state: "resting" }]} now={0} />
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/의견은 나중에 도착해요/)).toHaveTextContent("피클 의견은");
  },
};
