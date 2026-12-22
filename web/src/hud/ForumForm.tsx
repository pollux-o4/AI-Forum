import { type FormEvent, useState } from "react";
import {
  type ForumPreset,
  type Participant,
  type VenueTheme,
  validateLineupDiversity,
} from "../protocol/forum";
import { Icon } from "../ui/Icon";
import { Segmented } from "../ui/Segmented";
import { DEFAULT_PARTICIPANTS, LineupEditor } from "./LineupEditor";
import { TOPIC_LIMIT } from "./QuickAnalysisForm";
import { VenuePicker } from "./VenuePicker";

export type Speech = "hosted" | "demo";

export interface NewForum {
  topic: string;
  presetId?: string;
  venueTheme: VenueTheme;
  participants: Participant[];
  engine: Speech;
}

/** 포럼을 열 때 정하는 것. 창을 오가도 남도록 창이 들고 있는다. */
export function useForumDraft(presets: readonly ForumPreset[], hosted: boolean) {
  const [preset, setPreset] = useState<ForumPreset | undefined>(presets[0]);
  const [topic, setTopic] = useState(preset?.topic ?? "");
  const [venueTheme, setVenueTheme] = useState<VenueTheme>(preset?.venue_theme ?? "hd2d_hall");
  const [participants, setParticipants] = useState(preset?.participants ?? DEFAULT_PARTICIPANTS);
  const [engine, setEngine] = useState<Speech>(hosted ? "hosted" : "demo");
  const lineupError = validateLineupDiversity(participants);
  return {
    preset,
    lineupError,
    ready: topic.trim() !== "" && lineupError === null,
    value: { topic: topic.trim(), presetId: preset?.id, venueTheme, participants, engine },
    topic,
    writeTopic: (next: string) => {
      setTopic(next);
      setPreset(undefined);
    },
    choosePreset: (next: ForumPreset) => {
      setPreset(next);
      setTopic(next.topic);
      setVenueTheme(next.venue_theme ?? venueTheme);
      setParticipants(next.participants);
    },
    setVenueTheme,
    setParticipants,
    setEngine,
  };
}

interface ForumFormProps {
  draft: ReturnType<typeof useForumDraft>;
  presets: readonly ForumPreset[];
  hosted: boolean;
  renderPreview: (venue: VenueTheme) => Promise<string>;
  onSubmit: () => void;
}

const SPEECHES = [
  { id: "hosted", label: "AI가 직접 토론" },
  { id: "demo", label: "예시 대본" },
] as const;

export function ForumForm({ draft, presets, hosted, renderPreview, onSubmit }: ForumFormProps) {
  const { value, lineupError } = draft;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  return (
    <form id="new-forum" onSubmit={submit} className="flex flex-col gap-7">
      {presets.length > 0 ? (
        <fieldset>
          <legend className="title">추천 주제</legend>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {presets.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={draft.preset?.id === item.id}
                onClick={() => draft.choosePreset(item)}
                className="choice p-4"
              >
                <span className="block text-[0.9375rem] font-semibold">{item.title}</span>
                <span className="hint mt-1 line-clamp-2">{item.description}</span>
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}
      <label className="flex flex-col gap-2">
        <span className="title">토론 주제</span>
        <input
          value={draft.topic}
          maxLength={TOPIC_LIMIT}
          onChange={(event) => draft.writeTopic(event.target.value)}
          placeholder="예: AI가 코드 리뷰를 대신하면 개발자는 무엇을 할까?"
          aria-describedby="topic-help"
          className="field"
        />
        {value.topic ? null : (
          <span id="topic-help" className="text-[0.8125rem] text-alert">
            주제를 적으면 포럼을 만들 수 있습니다.
          </span>
        )}
      </label>
      {hosted ? (
        <div className="flex flex-col gap-3">
          <span className="title">연사의 말</span>
          <Segmented
            label="연사의 말"
            options={SPEECHES}
            value={value.engine}
            onChange={draft.setEngine}
          />
          {value.engine === "demo" ? (
            <p className="hint">정해진 문장으로 진행을 둘러봅니다. 실제 분석이 아닙니다.</p>
          ) : null}
        </div>
      ) : (
        <p className="hint -mt-4">
          이 서버에는 AI가 연결되지 않아 연사들이 예시 대본으로 말합니다. 만든 뒤 내 AI를 초대할 수
          있습니다.
        </p>
      )}
      <VenuePicker
        value={value.venueTheme}
        renderPreview={renderPreview}
        onChange={draft.setVenueTheme}
      />
      <details
        className="group rounded-3xl bg-fill p-4 sm:p-5"
        open={lineupError ? true : undefined}
      >
        <summary className="title flex cursor-pointer list-none items-center justify-between">
          참여자 {value.participants.length}명
          <span className="text-faint transition-transform duration-300 ease-soft group-open:rotate-180">
            <Icon name="chevron" />
          </span>
        </summary>
        {lineupError ? (
          <p role="alert" className="mt-2 text-[0.8125rem] text-alert">
            서로 다른 관점을 가진 토론자가 두 명 이상 필요합니다.
          </p>
        ) : null}
        <LineupEditor participants={value.participants} onChange={draft.setParticipants} />
      </details>
    </form>
  );
}
