import { type KeyboardEvent, useId, useRef } from "react";
import { calledIn } from "../protocol/calls";
import { nextVisit } from "../protocol/visits";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import { completeCall, matchesOf, type Recipient, withoutCall } from "./recipients";

interface RoomComposerProps {
  /** 방에 있는 AI가 먼저, 부를 수 있는 내 AI가 그다음이다. */
  ais: readonly Recipient[];
  now: number;
  busy: boolean;
  /** 부르지 않아도 이 PC의 AI가 바로 받는다(FORUM-017). */
  led?: boolean;
  text: string;
  onTextChange: (text: string) => void;
  /** 성공하면 true. 실패하면 적은 글을 그대로 둔다. */
  onSend: (body: string, to?: Recipient) => Promise<boolean>;
}

const canType = () => window.matchMedia("(pointer: fine)").matches;

/** 자리에 없는 AI가 언제 시작하는지. 보내고 나서야 기다린다는 것을 알게 하지 않는다. */
function describeStart(ai: Recipient, now: number, led?: boolean): string {
  const next = nextVisit(ai, now);
  if (led) return `지금 있는 AI가 먼저 시작해요. ${ai.name} 합류: ${next ?? "앱이 확인하러 올 때"}`;
  return `${ai.outside ? "보내면 방에 초대해요. " : ""}${next ? `${next} 확인하고 시작해요.` : "앱이 확인하러 올 때 시작해요."}`;
}

/** 적어서 보내면 된다. 특정 AI가 필요할 때만 @로 부른다. */
export function RoomComposer(props: RoomComposerProps) {
  const { ais, now, busy, led, text, onTextChange, onSend } = props;
  const input = useRef<HTMLTextAreaElement>(null);
  const hintId = useId();
  const written = useRef(text);
  written.current = text;
  const called = calledIn(text, ais);
  const matches = called ? [] : matchesOf(text, ais);
  const here = ais.filter((ai) => !ai.outside);
  const to = called ?? (here.length === 1 && !led ? here[0] : undefined);
  const hint = to?.away ? describeStart(to, now, led) : undefined;
  /** 이름을 고르는 중에 보내면 부르려던 AI가 아니라 모두에게 간다. */
  const blocked = busy || matches.length > 0 || !(called ? withoutCall(text, called) : text).trim();
  const send = async () => {
    if (blocked || !(await onSend(text.trim(), to))) return;
    if (written.current === text) onTextChange(""); // 기다리는 동안 새로 적은 글은 남긴다.
  };
  const pick = (ai: Recipient) => {
    onTextChange(completeCall(text, ai));
    input.current?.focus();
  };
  const startCall = () => {
    if (matches.length === 0) onTextChange(`${text}${/\S$/.test(text) ? " " : ""}@`);
    input.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    if (matches.length === 0 && !canType()) return; // 휴대폰의 Enter는 줄바꿈이다.
    event.preventDefault();
    if (matches.length > 0) pick(matches[0]);
    else void send();
  };
  return (
    <form
      aria-label="요청 입력"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
      className="material mx-auto flex w-full max-w-3xl flex-col gap-2 rounded-[1.75rem] p-2"
    >
      {matches.length > 0 ? (
        <ul aria-label="부를 AI" className="flex flex-wrap gap-1">
          {matches.map((ai) => (
            <li key={ai.id}>
              <button type="button" onClick={() => pick(ai)} className="btn gap-2 pl-1.5">
                <Avatar name={ai.name} />
                {ai.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {hint ? (
        <p id={hintId} className="hint px-3">
          {hint}
        </p>
      ) : null}
      <div className="composer items-end">
        <button
          type="button"
          aria-label="AI 부르기"
          onClick={startCall}
          className="btn btn-plain btn-icon"
        >
          <Icon name="at" />
        </button>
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
          placeholder={led ? "무엇이든 말하세요" : "모두에게 묻기"}
        />
        <button
          type="submit"
          aria-label="보내기"
          disabled={blocked}
          className="btn btn-primary btn-icon"
        >
          <Icon name="send" />
        </button>
      </div>
    </form>
  );
}
