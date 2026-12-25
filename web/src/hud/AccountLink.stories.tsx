import type { Meta, StoryObj } from "@storybook/react-vite";
import { fakeAccount } from "../../scenarios/fakeAccount";
import { AccountLink } from "./AccountLink";

const meta = {
  title: "조합/AccountLink",
  component: AccountLink,
} satisfies Meta<typeof AccountLink>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SignedOut: Story = {
  name: "로그인 전",
  args: {
    account: fakeAccount({ signIn: ["kakao", "google"] }),
  },
};

export const NoMethods: Story = {
  name: "로그인 방법이 없는 서버",
  args: { account: fakeAccount({ signIn: [] }) },
};

export const SignedIn: Story = {
  name: "로그인됨",
  args: {
    account: { ...fakeAccount({}), kept: true, email: "user@example.com" },
  },
};

export const Unknown: Story = {
  name: "아직 모름",
  args: { account: null },
};
