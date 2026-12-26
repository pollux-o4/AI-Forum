import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn } from "storybook/test";
import { myAis } from "../../scenarios/pcRoom";
import { NOW, pickle, roomAis } from "../../scenarios/roomViews";
import { RoomComposer } from "./RoomComposer";
import { type Recipient, recipientsOf } from "./recipients";

function ControlledComposer(props: {
  ais: readonly Recipient[];
  busy?: boolean;
  onSend: (body: string, to?: Recipient) => Promise<boolean>;
}) {
  const [text, setText] = useState("");
  return (
    <RoomComposer
      ais={props.ais}
      now={NOW}
      busy={props.busy ?? false}
      text={text}
      onTextChange={setText}
      onSend={props.onSend}
    />
  );
}

const meta = {
  title: "방/입력 칸",
  component: ControlledComposer,
  args: {
    ais: recipientsOf(roomAis, [], true),
    onSend: fn(async () => true),
  },
} satisfies Meta<typeof ControlledComposer>;
export default meta;
type Story = StoryObj<typeof meta>;

export const PickRecipient: Story = {
  name: "받는 AI를 고르면 버튼이 요청으로 바뀐다",
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("radio", { name: pickle.name }));
    const button = canvas.getByRole("button", { name: "요청" });
    await userEvent.type(canvas.getByRole("textbox"), "시간표 확인해 줘");
    await userEvent.click(button);
    await expect(args.onSend).toHaveBeenCalledWith(
      "시간표 확인해 줘",
      expect.objectContaining({ id: pickle.id }),
    );
    await expect(canvas.getByRole("textbox")).toHaveValue("");
  },
};

export const SendFailsKeepsText: Story = {
  name: "보내기 실패하면 글이 남는다",
  args: { onSend: fn(async () => false) },
  play: async ({ args, canvas, userEvent }) => {
    const input = canvas.getByRole("textbox");
    await userEvent.type(input, "주말 계획 짜 줘");
    await userEvent.click(canvas.getByRole("button", { name: "논의 시작" }));
    await expect(args.onSend).toHaveBeenCalledWith("주말 계획 짜 줘", undefined);
    await expect(input).toHaveValue("주말 계획 짜 줘");
  },
};

let answer: (ok: boolean) => void = () => {};
export const TypingWhileSending: Story = {
  name: "보내는 동안 새로 적은 글은 지워지지 않는다",
  args: {
    onSend: fn(
      () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    ),
  },
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByRole("textbox");
    await userEvent.type(input, "첫 번째");
    await userEvent.click(canvas.getByRole("button", { name: "논의 시작" }));
    await userEvent.type(input, " 그리고 두 번째");
    answer(true);
    await new Promise((resolve) => setTimeout(resolve));
    await expect(input).toHaveValue("첫 번째 그리고 두 번째");
  },
};

export const SingleAi: Story = {
  name: "AI가 하나뿐",
  args: { ais: recipientsOf([pickle], [], true) },
};

export const CallByName: Story = {
  name: "@로 방에 없는 내 AI를 부른다",
  args: {
    ais: recipientsOf([{ ...pickle, id: "a1", name: "코덱스", companion: undefined }], myAis, true),
  },
  play: async ({ args, canvas, userEvent }) => {
    const input = canvas.getByRole("textbox");
    await userEvent.type(input, "@피");
    await expect(canvas.queryByRole("radio", { name: "코덱스" })).toBeNull();
    await expect(canvas.getByRole("button", { name: "요청" })).toBeDisabled();
    await userEvent.type(input, "{Enter}숙소 찾아 줘");
    await expect(input).toHaveValue("@피클 숙소 찾아 줘");
    await expect(canvas.getByRole("radio", { name: "피클" })).toBeChecked();
    await expect(input).toHaveAccessibleDescription(/보내면 방에 초대해요/);
    await userEvent.click(canvas.getByRole("button", { name: "요청" }));
    await expect(args.onSend).toHaveBeenCalledWith(
      "숙소 찾아 줘",
      expect.objectContaining({ id: myAis[0].id, outside: true }),
    );
  },
};
