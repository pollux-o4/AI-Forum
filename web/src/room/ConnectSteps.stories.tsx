import type { Meta, StoryObj } from "@storybook/react-vite";
import { ConnectSteps } from "./ConnectSteps";

const meta = {
  title: "방/연결 안내",
  component: ConnectSteps,
  args: {
    name: "피클",
    app: "claude",
    accessKey: "EXAMPLEKEY1234",
    origin: "https://forum.example",
    state: "new",
  },
} satisfies Meta<typeof ConnectSteps>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Waiting: Story = {
  name: "들어오기를 기다리는 중",
};

export const Joined: Story = {
  name: "들어옴",
  args: { state: "resting" },
};

export const LocalOrigin: Story = {
  name: "이 컴퓨터 주소",
  args: { origin: "http://localhost:5173" },
};
