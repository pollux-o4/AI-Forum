import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { presets } from "../../scenarios/moments";
import { renderVenuePreview } from "../stage/preview";
import { SessionCreatorModal } from "./SessionCreatorModal";

const meta = {
  title: "조합/새 포럼",
  component: SessionCreatorModal,
  tags: ["!autodocs"],
  args: {
    presets,
    busy: false,
    renderPreview: async (venue) => renderVenuePreview(venue),
    onClose: fn(),
    onCreate: fn(async () => true),
  },
} satisfies Meta<typeof SessionCreatorModal>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const NoPresets: Story = {
  name: "추천 주제가 없음",
  args: { presets: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "포럼 만들기" })).toBeDisabled();
  },
};
export const Busy: Story = { name: "만드는 중", args: { busy: true } };
export const FailedKeepsInput: Story = {
  name: "실패해도 적은 주제가 남는다",
  args: { onCreate: fn(async () => false) },
  play: async ({ args, canvas, userEvent }) => {
    const topic = canvas.getByLabelText("토론 주제");
    await userEvent.clear(topic);
    await userEvent.type(topic, "원격 근무는 계속될까?");
    await userEvent.click(canvas.getByRole("button", { name: "포럼 만들기" }));
    await expect(args.onCreate).toHaveBeenCalledOnce();
    await expect(args.onClose).not.toHaveBeenCalled();
    await expect(topic).toHaveValue("원격 근무는 계속될까?");
  },
};
