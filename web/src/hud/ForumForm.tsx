import { type FormEvent, useState } from "react";
import { type Participant, type VenueTheme, validateLineupDiversity } from "../protocol/forum";
import { Icon } from "../ui/Icon";
import { Segmented } from "../ui/Segmented";
import { DEFAULT_PARTICIPANTS, LineupEditor } from "./LineupEditor";
import { TOPIC_LIMIT } from "./QuickAnalysisForm";
import { VenuePicker } from "./VenuePicker";

export type Speech = "hosted" | "demo";

export interface NewForum {
  topic: string;
  /** 예시 고민을 고치지 않고 그대로 쓸 때. */
  starterId?: string;
  venueTheme: VenueTheme;
  /** 고르지 않으면 서버가 관점이 다른 연사들을 앉힌다. */
  participants?: Participant[];
  engine: Speech;
}

/** 로비에서 적거나 고른 것. */
export interface FirstDraft {
  topic: string;
  id?: string;
  venue?: VenueTheme;
}

/** 포럼을 열 때 정하는 것. 창을 오가도 남도록 창이 들고 있는다. */
export function useForumDraft(hosted: boolean, first: FirstDraft) {
  const [starterId, setStarterId] = useState(first.id);
  const [topic, setTopic] = useState(first.topic);
  const [venueTheme, setVenueTheme] = useState<VenueTheme>(first.venue ?? "hd2d_hall");
  const [participants, setParticipants] = useState<Participant[]>();
  const [engine, setEngine] = useState<Speech>(hosted ? "hosted" : "demo");
  const lineupError = participants ? validateLineupDiversity(participants) : null;
  return {
    lineupError,
    ready: topic.trim() !== "" && lineupError === null,
    value: { topic: topic.trim(), starterId, venueTheme, participants, engine },
    topic,
    writeTopic: (next: string) => {
      setTopic(next);
      setStarterId(undefined);
    },
    setVenueTheme,
    setParticipants,
    setEngine,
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
            onChange={draft.setEngine}
          />
          {value.engine === "demo" ? (
            <p className="hint">정해진 대본으로 진행 과정을 체험해요. 실제 분석이 아니에요.</p>
          ) : null}
        </div>
      ) : (
        <p className="hint">
          이 서버에는 AI가 연결되지 않아 예시 대본으로 진행해요. 시작한 뒤 내 AI를 초대할 수 있어요.
        </p>
      )}
      <VenuePicker value={value.venueTheme} onChange={draft.setVenueTheme} />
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
          <LineupEditor participants={value.participants} onChange={draft.setParticipants} />
        ) : (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="hint">선택하지 않으면 관점이 다른 연사로 자동 구성해요.</p>
            <button
              type="button"
              onClick={() => draft.setParticipants(DEFAULT_PARTICIPANTS)}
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
