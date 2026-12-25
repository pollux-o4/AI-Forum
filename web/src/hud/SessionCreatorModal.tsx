import { useState } from "react";
import type { Account, Analysis } from "../protocol/account";
import { Segmented } from "../ui/Segmented";
import { DecisionDialog } from "./DecisionDialog";
import { Dialog } from "./Dialog";
import { type FirstDraft, ForumForm, type NewForum, useForumDraft } from "./ForumForm";
import { QuickAnalysisForm } from "./QuickAnalysisForm";

interface SessionCreatorModalProps {
  account: Account;
  first: FirstDraft;
  busy: boolean;
  onClose: () => void;
  /** 성공하면 그 포럼으로 간다. 실패하면 입력한 내용을 그대로 둔다. */
  onCreate: (input: NewForum) => void;
  onAnalyze: (topic: string) => Promise<Analysis | null>;
  /** 이용량이 모자라거나 다른 길이 필요할 때. */
  onOpenPlans: (blocked: boolean) => void;
}

const WAYS = [
  { id: "quick", label: "빠른 분석" },
  { id: "forum", label: "토론 관람" },
] as const;

/** 시작하는 한 곳. 결과만 볼지, 토론을 지켜볼지 먼저 고른다. */
export function SessionCreatorModal(props: SessionCreatorModalProps) {
  const { account, busy, onOpenPlans } = props;
  const { hosted, costs } = account;
  const [way, setWay] = useState<(typeof WAYS)[number]["id"]>(hosted ? "quick" : "forum");
  const [result, setResult] = useState<Analysis | null>(null);
  const draft = useForumDraft(hosted, props.first);

  const quick = way === "quick";
  const paid = hosted && (quick || draft.value.engine === "hosted");
  const cost = quick ? costs.quick : costs.forum;
  const { left } = account.allowance;
  const short = paid && left < cost;
  const ready = quick ? hosted && draft.value.topic !== "" : draft.ready;

  const analyze = async () => {
    if (!ready || busy) return;
    if (short) return onOpenPlans(true);
    const made = await props.onAnalyze(draft.value.topic);
    if (made) setResult(made);
  };
  const create = () => {
    if (ready && !busy) props.onCreate(draft.value);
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
      title="새로 시작"
      onClose={props.onClose}
      actions={
        <div className="flex w-full flex-wrap items-center justify-end gap-x-4 gap-y-2">
          {paid ? (
            <button
              type="button"
              onClick={() => onOpenPlans(short)}
              className={`btn btn-plain tabular-nums ${short ? "text-alert" : ""}`}
            >
              {quick ? "이용량" : "시작 시 이용량"} {cost} · 잔여 {left}
            </button>
          ) : quick ? null : (
            <button type="button" onClick={() => onOpenPlans(false)} className="btn btn-plain">
              이용 방법
            </button>
          )}
          {quick && !hosted ? (
            <button
              type="button"
              onClick={() => onOpenPlans(false)}
              className="btn btn-primary w-full sm:w-auto"
            >
              내 AI 이용 방법
            </button>
          ) : quick && short ? (
            <button
              type="button"
              onClick={() => onOpenPlans(true)}
              className="btn btn-primary w-full sm:w-auto"
            >
              계속 이용하는 방법
            </button>
          ) : (
            <button
              type="submit"
              form={quick ? "quick-analysis" : "new-forum"}
              disabled={!ready || busy}
              className="btn btn-primary w-full sm:w-auto sm:min-w-40"
            >
              {quick ? (
                busy ? (
                  <span className="animate-breathe">전문가 검토 중…</span>
                ) : (
                  "분석 시작"
                )
              ) : busy ? (
                "시작 중"
              ) : (
                "토론 시작"
              )}
            </button>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-7">
        <Segmented label="시작 방식" options={WAYS} value={way} onChange={setWay} disabled={busy} />
        {quick ? (
          <QuickAnalysisForm
            topic={draft.topic}
            hosted={hosted}
            onTopicChange={draft.writeTopic}
            onSubmit={() => void analyze()}
          />
        ) : (
          <ForumForm draft={draft} hosted={hosted} onSubmit={create} />
        )}
      </div>
    </Dialog>
  );
}
