import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { at } from "../../scenarios/moments";
import { CharacterPopover } from "./CharacterPopover";

const [host, participant, ...others] = at("opening").session.participants;
const opponents = [host, ...others];

const meta = {
  title: "조합/연사 정보",
  component: CharacterPopover,
  parameters: { layout: "fullscreen" },
  // 떠 있는 창이라 문서 한 장에 여럿을 그리면 겹친다.
  tags: ["!autodocs"],
  decorators: [
    (Story) => (
      <div style={{ position: "relative", minHeight: 520 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    selection: {
      participant,
      actionState: "rebuttal_ready",
      innerThought: "저 수치에는 운영 비용이 빠져 있다.",
      side: "left",
    },
    opponents,
    disabled: false,
    onCommand: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof CharacterPopover>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const Disabled: Story = { name: "지시할 수 없음", args: { disabled: true } };
export const Alone: Story = { name: "상대가 없음", args: { opponents: [] } };
export const Rebut: Story = {
  name: "상대를 골라 반론시키기",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox", { name: "반론할 상대" }));
    await userEvent.click(await canvas.findByRole("option", { name: "강태윤에게" }));
    await userEvent.click(canvas.getByRole("button", { name: "반론시키기" }));
    await expect(args.onCommand).toHaveBeenCalledWith({
      kind: "rebut",
      actorId: participant.id,
      opponentId: "guest-kang",
    });
    await expect(args.onClose).toHaveBeenCalledOnce();
  },
};
