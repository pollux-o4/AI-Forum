import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import {
  assignedJob,
  blockedJob,
  muse,
  pickle,
  reportedJob,
  roomAis,
} from "../../scenarios/roomViews";
import { JobRow } from "./JobRow";

const meta = {
  title: "방/맡은 일",
  component: JobRow,
  args: {
    job: reportedJob,
    name: muse.name,
    ais: roomAis,
    busy: false,
    onRead: fn(async () => "안목해변 기준 도보 15분 안쪽 카페 두 곳입니다."),
    onRedo: fn(async () => true),
    onHandOff: fn(),
  },
} satisfies Meta<typeof JobRow>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ReportedRedo: Story = {
  name: "보고 후 다시 부탁",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "다시 부탁" }));
    await userEvent.type(canvas.getByRole("textbox"), "주차되는 곳으로 바꿔 줘{Enter}");
    await expect(args.onRedo).toHaveBeenCalledWith("주차되는 곳으로 바꿔 줘");
  },
};

export const BlockedHandOff: Story = {
  name: "막힌 일 다른 AI에게 넘기기",
  args: { job: blockedJob, name: pickle.name },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "다른 AI에게" }));
    await userEvent.click(canvas.getByRole("button", { name: muse.name }));
    await expect(args.onHandOff).toHaveBeenCalledWith(muse.id);
  },
};

export const Assigned: Story = {
  name: "진행 중",
  args: { job: assignedJob, name: muse.name },
};

export const Done: Story = {
  name: "끝남",
  args: {
    job: { ...assignedJob, status: "done", gist: "역 근처 식당 3곳을 정리했습니다." },
    name: muse.name,
  },
};
