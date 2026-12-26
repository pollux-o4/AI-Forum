import { type KeyboardEvent, useId, useRef, useState } from "react";
import { nextVisit } from "../protocol/visits";
import { calledIn, completeCall, matchesOf, type Recipient, withoutCall } from "./recipients";

interface RoomComposerProps {
  /** 방에 있는 AI가 먼저, 부를 수 있는 내 AI가 그다음이다. */
  ais: readonly Recipient[];
  now: number;
  busy: boolean;
  text: string;
  onTextChange: (text: string) => void;
  /** 성공하면 true. 실패하면 적은 글을 그대로 둔다. */
  onSend: (body: string, to?: Recipient) => Promise<boolean>;
}

const ALL = "";
const canType = () => window.matchMedia("(pointer: fine)").matches;

/** 보내면 언제 시작하는지. 보내고 나서야 기다린다는 것을 알게 하지 않는다. */
function describeStart(ai: Recipient, now: number): string {
  const next = nextVisit(ai, now);
  return `${ai.outside ? "보내면 방에 초대해요. " : ""}${next ? `${next} 확인하고 시작해요.` : "앱이 확인하러 올 때 시작해요."}`;
}

/** 모두에게 물으면 의논하고, 한 AI를 고르거나 @로 부르면 바로 맡긴다. */
export function RoomComposer(props: RoomComposerProps) {
  const { ais, now, busy, text, onTextChange, onSend } = props;
  const input = useRef<HTMLTextAreaElement>(null);
  const [picked, setPicked] = useState(ALL);
  const here = ais.filter((ai) => !ai.outside);
  const called = calledIn(text, ais);
  const to =
    called ?? ais.find((ai) => ai.id === picked) ?? (here.length === 1 ? here[0] : undefined);
  /** @를 적는 동안에는 이름이 맞는 AI만, 평소에는 방에 있는 AI와 받을 AI만 보인다. */
  const matches = matchesOf(text, ais);
  const shown = matches.length > 0 ? matches : ais.filter((ai) => !ai.outside || ai === to);
  const body = (called ? withoutCall(text, called) : text).trim();
  const written = useRef(text);
  written.current = text;
  /** 이름을 고르는 중에 보내면 부르려던 AI가 아니라 모두에게 간다. */
  const choosing = matches.length > 0 && !called;
  const hint = choosing ? "부를 AI를 선택하세요." : to?.away ? describeStart(to, now) : undefined;
  const hintId = useId();
  const blocked = !body || busy || choosing;
  const send = async () => {
    if (blocked || !(await onSend(body, to))) return;
    if (written.current === text) onTextChange(""); // 기다리는 동안 새로 적은 글은 남긴다.
  };
  const pick = (id: string) => {
    const match = matches.find((ai) => ai.id === id);
    if (match) {
      onTextChange(completeCall(text, match));
      input.current?.focus();
      return;
    }
    if (called) onTextChange(withoutCall(text, called)); // 단추로 바꾸면 적은 이름은 거둔다.
    setPicked(id);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const enter = event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing;
    if (enter && matches.length > 0) {
      event.preventDefault();
      pick(matches[0].id);
      return;
    }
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
      {shown.length > 1 || matches.length > 0 ? (
        // 휴대폰에서는 적기 시작할 때 나온다. 늘 두면 읽는 자리를 가린다.
        <fieldset className="recipients">
          <legend className="sr-only">요청 대상</legend>
          {[...(matches.length > 0 ? [] : [{ id: ALL, name: "전체 논의" }]), ...shown].map(
            (option) => (
              <label key={option.id} className="chip">
                <input
                  type="radio"
                  name="recipient"
                  className="sr-only"
                  checked={(to?.id ?? ALL) === option.id}
                  onChange={() => pick(option.id)}
                />
                {option.name}
              </label>
            ),
          )}
        </fieldset>
      ) : null}
      {hint ? (
        <p id={hintId} className="hint px-3">
          {hint}
        </p>
      ) : null}
      <div className="composer items-end">
        <textarea
          ref={input}
          rows={1}
          className="scroll-list"
          maxLength={1000}
          value={text}
          onChange={(event) => onTextChange(event.target.value)}
          onKeyDown={onKeyDown}
          aria-label="요청 내용"
          aria-describedby={hint ? hintId : undefined}
          placeholder={to ? `${to.name}에게 요청할 업무` : "주제 또는 @AI 이름"}
        />
        <button type="submit" disabled={blocked} className="btn btn-primary">
          {to ? "요청" : "논의 시작"}
        </button>
      </div>
    </form>
  );
}
