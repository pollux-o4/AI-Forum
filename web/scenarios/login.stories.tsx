import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { LoginApp } from "../src/LoginApp";
import { fakeHome, type HomeSituation } from "./fakeHome";

function LoginScenario(situation: HomeSituation) {
  const { login } = fakeHome(situation);
  return <LoginApp connect={() => ({ ...login("/session/1"), go: fn() })} />;
}

const meta = {
  title: "상황/로그인",
  component: LoginScenario,
  parameters: { layout: "fullscreen", controls: { disable: true } },
  tags: ["!autodocs"],
} satisfies Meta<typeof LoginScenario>;
export default meta;
type Story = StoryObj<typeof meta>;

export const First: Story = {
  name: "처음",
  args: {},
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "모든 기기에서 계속 이용하세요" }),
    ).toBeVisible();
    await expect(canvas.getByRole("link", { name: "로그인하지 않고 계속하기" })).toBeVisible();
  },
};

export const SignedIn: Story = {
  name: "로그인되어 있다",
  args: { kept: true, email: "user@example.com" },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "로그인 상태예요" })).toBeVisible();
    await expect(canvas.getByText("user@example.com")).toBeVisible();
  },
};

export const NoMethods: Story = {
  name: "로그인 방법이 없는 서버",
  args: { signIn: [] },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(
        "다른 기기에서 복구 코드를 입력하면 포럼과 방을 계속 이용할 수 있어요.",
      ),
    ).toBeVisible();
  },
};
