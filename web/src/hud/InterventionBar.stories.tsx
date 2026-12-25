import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, fn } from "storybook/test";
import { InterventionBar } from "./InterventionBar";

const meta = {
  title: "조합/진행 도구",
  component: InterventionBar,
  args: {
    venue: "hd2d_hall",
    toneLevel: 0,
    disabled: false,
    onVenueChange: fn(),
    onToneCommit: fn(),
    onIntervene: fn(),
    onInsertPhase: fn(),
  },
} satisfies Meta<typeof InterventionBar>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { name: "기본" };
export const Calm: Story = { name: "차분한 분위기", args: { toneLevel: -35 } };
export const Provocative: Story = { name: "열띤 분위기", args: { toneLevel: 50 } };
export const Disabled: Story = { name: "포럼이 끝남", args: { disabled: true } };
export const KeepsDraft: Story = {
  name: "방식을 바꿔도 적던 말이 남는다",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox"), "전환 비용부터 봅시다");
    await userEvent.click(canvas.getByRole("radio", { name: "쟁점 던지기" }));
    await userEvent.click(canvas.getByRole("button", { name: "보내기" }));
    await expect(args.onIntervene).toHaveBeenCalledWith("inject_issue", "전환 비용부터 봅시다");
  },
};
export const ToneCommitsOnce: Story = {
  name: "분위기는 손을 뗄 때 정해진다",
  play: async ({ args, canvas }) => {
    const slider = canvas.getByRole("slider", { name: "토론 분위기" });
    fireEvent.change(slider, { target: { value: "20" } });
    fireEvent.change(slider, { target: { value: "30" } });
    await expect(args.onToneCommit).not.toHaveBeenCalled();
    fireEvent.pointerUp(slider);
    await expect(args.onToneCommit).toHaveBeenCalledExactlyOnceWith(30);
  },
};
