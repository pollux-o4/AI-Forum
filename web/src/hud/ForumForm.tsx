import { type FormEvent, useState } from "react";
import { validateLineupDiversity } from "../protocol/forum";
import { type FirstDraft, type NewForum, newForum, TOPIC_LIMIT } from "../protocol/newForum";
import { Icon } from "../ui/Icon";
import { Segmented } from "../ui/Segmented";
import { DEFAULT_PARTICIPANTS, LineupEditor } from "./LineupEditor";
import { VenuePicker } from "./VenuePicker";

/** 창을 오가도 남도록 창이 들고 있는다. */
export function useForumDraft(hosted: boolean, first: FirstDraft) {
  const [value, setValue] = useState(() => newForum(first, hosted));
  const set = (patch: Partial<NewForum>) => setValue((now) => ({ ...now, ...patch }));
  const topic = value.topic.trim();
  const lineupError = value.participants ? validateLineupDiversity(value.participants) : null;
  return {
    set,
    lineupError,
    ready: topic !== "" && lineupError === null,
    topic: value.topic,
    value: { ...value, topic },
    /** 추천 주제를 고치면 더는 그 주제가 아니다. */
    writeTopic: (next: string) => set({ topic: next, starterId: undefined }),
  };
}

interface ForumFormProps {
  draft: ReturnType<typeof useForumDraft>;
  hosted: boolean;
  onSubmit: () => void;
}

const SPEECHES = [
  { id: "hosted", label: "AI가 직접 토론" },
  { id: "demo", label: "예시 대본" },
] as const;

export function ForumForm({ draft, hosted, onSubmit }: ForumFormProps) {
  const { value, lineupError } = draft;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  return (
    <form id="new-forum" onSubmit={submit} className="flex flex-col gap-7">
      <label className="flex flex-col gap-2">
        <span className="title">토론 주제</span>
        <input
          value={draft.topic}
          maxLength={TOPIC_LIMIT}
          onChange={(event) => draft.writeTopic(event.target.value)}
          placeholder="예: 전세로 살까, 집을 살까?"
          className="field"
        />
      </label>
      {hosted ? (
        <div className="flex flex-col gap-3">
          <span className="title">발언 방식</span>
          <Segmented
            label="발언 방식"
            options={SPEECHES}
            value={value.engine}
            onChange={(engine) => draft.set({ engine })}
          />
          {value.engine === "demo" ? (
            <p className="hint">정해진 대본으로 진행 과정을 체험해요. 실제 분석이 아니에요.</p>
          ) : null}
        </div>
      ) : (
        <p className="hint">예시 대본으로 진행돼요. 시작한 뒤 내 AI를 연사로 초대할 수 있어요.</p>
      )}
      <VenuePicker value={value.venueTheme} onChange={(venueTheme) => draft.set({ venueTheme })} />
      <details
        className="group rounded-3xl bg-fill p-4 sm:p-5"
        open={lineupError ? true : undefined}
      >
        <summary className="title flex cursor-pointer list-none items-center justify-between">
          {value.participants ? `연사 ${value.participants.length}명` : "연사 구성"}
          <span className="text-faint transition-transform duration-300 ease-soft group-open:rotate-180">
            <Icon name="chevron" />
          </span>
        </summary>
        {lineupError ? (
          <p role="alert" className="mt-2 text-[0.8125rem] text-alert">
            관점이 다른 토론자가 두 명 이상 필요해요.
          </p>
        ) : null}
        {value.participants ? (
          <LineupEditor
            participants={value.participants}
            onChange={(participants) => draft.set({ participants })}
          />
        ) : (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="hint">선택하지 않으면 관점이 다른 연사로 자동 구성해요.</p>
            <button
              type="button"
              onClick={() => draft.set({ participants: DEFAULT_PARTICIPANTS })}
              className="btn"
            >
              직접 선택
            </button>
          </div>
        )}
      </details>
    </form>
  );
}
