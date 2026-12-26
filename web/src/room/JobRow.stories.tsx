import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import {
  assignedJob,
  blockedJob,
  muse,
  NOW,
  pickle,
  reportedJob,
  roomAis,
} from "../../scenarios/roomViews";
import { JobRow } from "./JobRow";

const meta = {
  title: "방/담당 업무",
  component: JobRow,
  args: {
    job: reportedJob,
    name: muse.name,
    ais: roomAis,
    now: NOW,
    busy: false,
    onRead: fn(async () => ({
      from: muse.id,
      body: "안목해변 기준 도보 15분 안쪽 카페 두 곳입니다.",
    })),
    fileHref: () => "#file",
    onRetry: fn(),
    onRedo: fn(async () => true),
    onHandOff: fn(),
    onConfirm: fn(),
    alone: true,
  },
} satisfies Meta<typeof JobRow>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ReportedRedo: Story = {
  name: "보고 후 수정 요청",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "수정 요청" }));
    await userEvent.type(await canvas.findByRole("textbox"), "주차되는 곳으로 바꿔 줘{Enter}");
    await expect(args.onRedo).toHaveBeenCalledWith("주차되는 곳으로 바꿔 줘");
  },
};

export const BlockedHandOff: Story = {
  name: "막힌 일의 담당 변경",
  args: { job: blockedJob, name: pickle.name },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "담당 변경" }));
    await userEvent.click(canvas.getByRole("button", { name: muse.name }));
    await expect(args.onHandOff).toHaveBeenCalledWith(muse.id);
  },
};

export const FailedRetry: Story = {
  name: "답을 받지 못한 일은 한 번에 다시 시도한다",
  args: { job: { ...blockedJob, failed: true }, name: pickle.name },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "다시 시도" }));
    await expect(args.onRetry).toHaveBeenCalledOnce();
  },
};

export const Assigned: Story = {
  name: "진행 중",
  args: { job: assignedJob, name: muse.name },
};

export const Done: Story = {
  name: "완료",
  args: {
    job: { ...assignedJob, status: "done", gist: "역 근처 식당 3곳을 정리했습니다." },
    name: muse.name,
  },
};
