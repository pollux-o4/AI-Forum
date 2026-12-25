import type { Meta, StoryObj } from "@storybook/react-vite";
import { SignInButtons } from "./SignInButtons";

const meta = {
  title: "로비/SignInButtons",
  component: SignInButtons,
  args: {
    back: "/",
    methods: ["kakao", "google"],
  },
} satisfies Meta<typeof SignInButtons>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "기본",
};
