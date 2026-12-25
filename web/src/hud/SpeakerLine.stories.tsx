import type { Meta, StoryObj } from "@storybook/react-vite";
import { SPEECH_ACTS } from "../protocol/forum";
import { SpeakerLine } from "./SpeakerLine";

const meta = {
  title: "조합/발언자 줄",
  component: SpeakerLine,
  args: { name: "서도현", act: "rebuttal" },
  argTypes: { act: { control: "select", options: SPEECH_ACTS } },
} satisfies Meta<typeof SpeakerLine>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const WithView: Story = { name: "관점까지", args: { view: "기회와 성장 관점" } };
export const Acts: Story = {
  name: "말의 종류",
  render: ({ name }) => (
    <div style={{ display: "grid", gap: 12 }}>
      {SPEECH_ACTS.map((act) => (
        <SpeakerLine key={act} name={name} act={act} />
      ))}
    </div>
  ),
};
