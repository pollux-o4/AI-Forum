import { useState } from "react";
import { type Account, type Analysis, describeCost } from "../protocol/account";
import type { FirstDraft, NewForum } from "../protocol/newForum";
import { Segmented } from "../ui/Segmented";
import { DecisionDialog } from "./DecisionDialog";
import { Dialog } from "./Dialog";
import { ForumForm, useForumDraft } from "./ForumForm";
import { QuickAnalysisForm } from "./QuickAnalysisForm";

interface SessionCreatorModalProps {
  account: Account;
  first: FirstDraft;
  busy: boolean;
  onClose: () => void;
  /** 성공하면 그 포럼으로 간다. 실패하면 입력한 내용을 그대로 둔다. */
  onCreate: (input: NewForum) => void;
  onAnalyze: (topic: string) => Promise<Analysis | null>;
  /** 이용량이 모자랄 때. */
  onOpenPlans: (blocked: boolean) => void;
}

const WAYS = [
  { id: "quick", label: "빠른 분석", start: "분석 시작", busy: "전문가 검토 중…" },
  { id: "forum", label: "토론", start: "토론 시작", busy: "시작 중" },
] as const;

/** 토론 없이 결과만 보거나, 무대와 연사를 직접 고르고 싶을 때. 서버에 AI가 없으면 분석은 고를 수 없다. */
export function SessionCreatorModal(props: SessionCreatorModalProps) {
  const { account, busy, onOpenPlans } = props;
  const { hosted, costs, allowance } = account;
  const [way, setWay] = useState<(typeof WAYS)[number]["id"]>(hosted ? "quick" : "forum");
  const [result, setResult] = useState<Analysis | null>(null);
  const draft = useForumDraft(hosted, props.first);

  const quick = way === "quick";
  const words = WAYS.find(({ id }) => id === way) ?? WAYS[1];
  const charged = !account.pc && (quick || draft.value.engine === "hosted");
  const cost = charged ? costs[way] : 0;
  const short = allowance.left < cost;
  const ready = quick ? draft.value.topic !== "" : draft.ready;

  const start = async () => {
    if (!ready || busy) return;
    if (short) return onOpenPlans(true);
    if (!quick) return props.onCreate(draft.value);
    setResult(await props.onAnalyze(draft.value.topic));
  };

  if (result) {
    return (
      <DecisionDialog
        key="result"
        decision={result.decision}
        onClose={props.onClose}
        actions={
          <button type="button" onClick={() => setResult(null)} className="btn">
            새 분석 시작
          </button>
        }
      />
    );
  }

  return (
    <Dialog
      key="form"
      title={hosted ? "다른 방식으로 시작" : "무대와 연사 고르기"}
      onClose={props.onClose}
      actions={
        <div className="flex w-full flex-wrap items-center justify-end gap-x-4 gap-y-2">
          {cost > 0 ? (
            <span className={`text-sm tabular-nums ${short ? "text-alert" : "text-muted"}`}>
              {describeCost(cost, allowance.left)}
            </span>
          ) : null}
          <button
            type="submit"
            form={quick ? "quick-analysis" : "new-forum"}
            disabled={!ready || busy}
            className="btn btn-primary w-full sm:w-auto sm:min-w-40"
          >
            {busy ? (
              <span className="animate-breathe">{words.busy}</span>
            ) : short ? (
              "계속 이용하는 방법"
            ) : (
              words.start
            )}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-7">
        {hosted ? (
          <Segmented
            label="시작 방식"
            options={WAYS}
            value={way}
            onChange={setWay}
            disabled={busy}
          />
        ) : null}
        {quick ? (
          <QuickAnalysisForm
            topic={draft.topic}
            onTopicChange={draft.writeTopic}
            onSubmit={() => void start()}
          />
        ) : (
          <ForumForm draft={draft} hosted={hosted} onSubmit={() => void start()} />
        )}
      </div>
    </Dialog>
  );
}
