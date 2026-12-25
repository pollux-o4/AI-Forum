import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import { LoginApp } from "../src/LoginApp";
import { fakeHome, type HomeSituation } from "./fakeHome";

const go = fn();

function LoginScenario(situation: HomeSituation) {
  const { login } = fakeHome(situation);
  return <LoginApp connect={() => ({ ...login("/session/1"), go })} />;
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

export const DeleteAccount: Story = {
  name: "계정을 삭제하면 로비에서 새로 시작한다",
  args: { kept: true, email: "user@example.com" },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "계정 삭제" }));
    const dialog = await screen.findByRole("dialog", { name: "계정 삭제" });
    await userEvent.click(within(dialog).getByRole("checkbox"));
    await userEvent.click(within(dialog).getByRole("button", { name: "계정 삭제" }));
    await waitFor(() => expect(go).toHaveBeenCalledWith("/?deleted=1"));
  },
};
