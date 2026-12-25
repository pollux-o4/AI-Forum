import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { fakeAccount } from "../../scenarios/fakeAccount";
import { LoginCard } from "./LoginCard";

const meta = {
  title: "로비/LoginCard",
  component: LoginCard,
  args: {
    back: "/",
    busy: false,
    onMakeKey: fn(async () => "EXAMPLEKEY7Q2M"),
    onRestore: fn(async () => true),
    onSignOut: fn(),
    onDelete: fn(),
  },
} satisfies Meta<typeof LoginCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SignIn: Story = {
  name: "로그인 전",
  args: {
    account: fakeAccount({ signIn: ["kakao", "google"] }),
  },
};

export const SignedIn: Story = {
  name: "로그인됨",
  args: {
    account: { ...fakeAccount({}), kept: true, email: "user@example.com" },
  },
};

export const NoMethods: Story = {
  name: "로그인 방법이 없는 서버",
  args: { account: fakeAccount({ signIn: [] }) },
};
