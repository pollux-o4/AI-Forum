import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect } from "storybook/test";
import { RoomApp } from "../src/RoomApp";
import { type FakeRoomOptions, fakeRooms } from "./fakeRooms";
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
    await expect(await canvas.findByRole("button", { name: "이대로 진행" })).toBeVisible();
  },
};

export const AiBlocked: Story = {
  name: "AI가 막혔다",
  args: { view: { ...sampleRoomView, asks: [workAsk] } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("도움이 필요해요")).toBeVisible();
  },
};

export const NoRooms: Story = {
  name: "방이 하나도 없다",
  args: { empty: true },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "내 AI 부르기" })).toBeVisible();
  },
};

export const Offline: Story = {
  name: "연결이 끊겼다",
  args: { view: sampleRoomView, offline: true },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("다시 연결하는 중")).toBeInTheDocument();
  },
};
