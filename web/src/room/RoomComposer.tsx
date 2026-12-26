import { type KeyboardEvent, useRef, useState } from "react";
import type { RoomAi } from "../protocol/room";

interface RoomComposerProps {
  ais: readonly RoomAi[];
  busy: boolean;
  text: string;
  onTextChange: (text: string) => void;
  /** 성공하면 true. 실패하면 적은 글을 그대로 둔다. */
  onSend: (body: string, to?: string) => Promise<boolean>;
}

const ALL = "";
const canType = () => window.matchMedia("(pointer: fine)").matches;

/** 모두에게 물으면 의논하고, 한 AI를 고르면 바로 맡긴다. */
export function RoomComposer(props: RoomComposerProps) {
  const { ais, busy, text, onTextChange, onSend } = props;
  const [picked, setPicked] = useState(ALL);
  const to = ais.length === 1 ? ais[0] : ais.find((ai) => ai.id === picked);
  const body = text.trim();
  const latest = useRef(body);
  latest.current = body;
  const send = async () => {
    if (!body || busy || !(await onSend(body, to?.id))) return;
    if (latest.current === body) onTextChange(""); // 기다리는 동안 새로 적은 글은 남긴다.
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const enter = event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing;
    if (!enter || !canType()) return; // 휴대폰의 Enter는 줄바꿈이다.
    event.preventDefault();
    void send();
  };
  return (
    <form
      aria-label="요청 입력"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
      data-used={Boolean(text || picked) || undefined}
      className="material mx-auto flex w-full max-w-3xl flex-col gap-2 rounded-[1.75rem] p-2"
    >
      {ais.length > 1 ? (
        // 휴대폰에서는 적기 시작할 때 나온다. 늘 두면 읽는 자리를 가린다.
        <fieldset className="recipients">
          <legend className="sr-only">요청 대상</legend>
          {[{ id: ALL, name: "전체 논의" }, ...ais].map((option) => (
            <label key={option.id} className="chip">
              <input
                type="radio"
                name="recipient"
                className="sr-only"
                checked={(to?.id ?? ALL) === option.id}
                onChange={() => setPicked(option.id)}
              />
              {option.name}
            </label>
          ))}
        </fieldset>
      ) : null}
      <div className="composer items-end">
        <textarea
          rows={1}
          className="scroll-list"
          maxLength={1000}
          value={text}
          onChange={(event) => onTextChange(event.target.value)}
          onKeyDown={onKeyDown}
          aria-label="요청 내용"
          placeholder={to ? `${to.name}에게 요청할 업무` : "함께 결정할 주제"}
        />
        <button type="submit" disabled={busy || !body} className="btn btn-primary">
          {to ? "요청" : "논의 시작"}
        </button>
      </div>
    </form>
  );
}
