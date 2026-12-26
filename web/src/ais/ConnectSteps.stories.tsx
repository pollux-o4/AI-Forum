import type { Meta, StoryObj } from "@storybook/react-vite";
import { ConnectSteps } from "./ConnectSteps";
import { doorOf } from "./connectGuide";

const open = { origin: "https://forum.example", onlyMine: false };

const meta = {
  title: "내 AI/연결 안내",
  component: ConnectSteps,
  args: { name: "피클", address: doorOf("pickle", "EXAMPLEKEY1234", open), joined: false },
} satisfies Meta<typeof ConnectSteps>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Waiting: Story = { name: "연결 대기 중" };
export const Joined: Story = { name: "연결됨", args: { joined: true } };
export const NeedsSettings: Story = {
  name: "앱 설정에 먼저 넣는 AI",
  args: { name: "클로드", address: doorOf("claude", "EXAMPLEKEY1234", open) },
};
export const OnlyMyDevices: Story = {
  name: "내 기기에서만 열리는 주소",
  args: { address: doorOf("pickle", "EXAMPLEKEY1234", { ...open, onlyMine: true }) },
};
