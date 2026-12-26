import { calledIn } from "../protocol/calls";
import type { Ask } from "../protocol/room";
import { describeSince } from "../protocol/time";
import { type AskProps, Discussion } from "./Discussion";
import { Exchange } from "./Exchange";

const PLAIN: ReadonlySet<Ask["stage"]> = new Set(["lead", "work", "closed"]);

/** 의논했거나 의논하는 중이면 고를 것이 있다. 나머지는 말을 주고받듯 보인다. */
const isDiscussion = (ask: Ask): boolean =>
  Boolean(ask.decision || ask.opinions?.length) || !PLAIN.has(ask.stage);

/** 부른 이름만 도드라지게. 보낸 말은 적은 그대로 남는다. */
function Said({ text, names }: { text: string; names: Readonly<Record<string, string>> }) {
  const called = calledIn(
    text,
    Object.values(names).map((name) => ({ name })),
  );
  if (!called) return text;
  const [before, ...after] = text.split(`@${called.name}`);
  return (
    <>
      {before}
      <b className="font-semibold text-accent">@{called.name}</b>
      {after.join(`@${called.name}`)}
    </>
  );
}

/** 사용자의 말 하나와 그 뒤에 일어난 모든 것. */
export function AskThread(props: AskProps) {
  const { ask, names } = props;
  const Reply = isDiscussion(ask) ? Discussion : Exchange;
  return (
    <li data-ask className="flex flex-col gap-4">
      <div className="ml-auto max-w-[88%] rounded-3xl rounded-br-lg bg-fill-strong px-4 py-2.5 text-[0.9375rem] leading-relaxed whitespace-pre-line">
        <Said text={ask.text} names={names} />
        {ask.notes?.map((note) => (
          <p key={note} className="mt-1 border-t border-line pt-1 text-muted">
            {note}
          </p>
        ))}
      </div>
      <time dateTime={ask.at} className="-mt-3 ml-auto text-xs text-faint">
        {describeSince(ask.at, props.now)}
      </time>
      <Reply {...props} />
    </li>
  );
}
