import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, screen, waitFor } from "storybook/test";
import { RoomApp } from "../src/RoomApp";
import { type FakeRoomOptions, fakeRooms } from "./fakeRooms";
import {
  myAis,
  pcMaking,
  pcReport,
  pcReported,
  pcThinking,
  readyPc,
  talkCombined,
  talkLeading,
  talkShared,
} from "./pcRoom";
import { chooseAsk, sampleRoomView, workAsk } from "./roomViews";

function RoomScenario(options: FakeRoomOptions) {
  const [connect] = useState(() => () => fakeRooms(options).connection);
  return <RoomApp connect={connect} />;
}

const meta = {
  title: "상황/방",
  component: RoomScenario,
  parameters: { layout: "fullscreen", controls: { disable: true } },
  tags: ["!autodocs"],
} satisfies Meta<typeof RoomScenario>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ReadyToChoose: Story = {
  name: "고를 때가 되었다",
  args: { view: { ...sampleRoomView, asks: [chooseAsk] } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "추천안으로 진행" })).toBeVisible();
  },
};

export const AiBlocked: Story = {
  name: "AI가 막혔다",
  args: { view: { ...sampleRoomView, asks: [workAsk] } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("도움 필요")).toBeVisible();
  },
};

export const NoRooms: Story = {
  name: "방이 하나도 없다",
  args: { empty: true },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "내 AI 초대" })).toBeVisible();
  },
};

export const Offline: Story = {
  name: "연결이 끊겼다",
  args: { view: sampleRoomView, offline: true },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("재연결 중")).toBeInTheDocument();
  },
};

export const PcThinking: Story = {
  name: "PC의 AI가 의논 중이다",
  args: { view: pcThinking, pc: readyPc },
};

export const PcMaking: Story = {
  name: "PC의 AI가 결과물을 만드는 중이다",
  args: { view: pcMaking, pc: readyPc },
};

export const PcReported: Story = {
  name: "결과물을 그 자리에서 읽는다",
  args: { view: pcReported, pc: readyPc, post: pcReport },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: /일정표 열기/ }));
    const day = await screen.findByRole("heading", { name: "토요일" });
    await waitFor(() => expect(day).toBeVisible());
    await expect(screen.getByRole("link", { name: "파일로 저장" })).toHaveAttribute(
      "href",
      "#file",
    );
  },
};

export const CallOutsider: Story = {
  name: "@로 방에 없는 내 AI를 불러 초대와 요청을 한 번에 한다",
  args: { view: pcThinking, pc: readyPc, ais: myAis, onAct: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(await canvas.findByRole("textbox"), "@피클 숙소 찾아 줘");
    await userEvent.click(canvas.getByRole("button", { name: "보내기" }));
    await waitFor(() =>
      expect(args.onAct).toHaveBeenCalledWith({
        kind: "ask",
        body: "@피클 숙소 찾아 줘",
        to: "ai-new",
      }),
    );
  },
};

export const Leading: Story = {
  name: "말하면 바로 받는다",
  args: { view: talkLeading, pc: readyPc },
};

export const Shared: Story = {
  name: "AI들이 나눠 한다",
  args: { view: talkShared, pc: readyPc },
};

export const Combined: Story = {
  name: "나눠 한 일을 하나로 받는다",
  args: { view: talkCombined, pc: readyPc, post: pcReport },
};
