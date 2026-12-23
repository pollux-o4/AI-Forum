import { useState } from "react";
import type { Account, Analysis } from "../protocol/account";
import type { ForumPreset, VenueTheme } from "../protocol/forum";
import { Segmented } from "../ui/Segmented";
import { DecisionView } from "./DecisionView";
import { Dialog } from "./Dialog";
import { ForumForm, type NewForum, useForumDraft } from "./ForumForm";
import { QuickAnalysisForm } from "./QuickAnalysisForm";

interface SessionCreatorModalProps {
  presets: readonly ForumPreset[];
  account: Account | null;
  analyses: readonly Analysis[];
  busy: boolean;
  renderPreview: (venue: VenueTheme) => Promise<string>;
  onClose: () => void;
  /** 성공하면 true. 실패하면 입력한 내용을 그대로 둔다. */
  onCreate: (input: NewForum) => Promise<boolean>;
  onAnalyze: (topic: string) => Promise<Analysis | null>;
  /** 이용량이 모자라거나 다른 길이 필요할 때. */
  onOpenPlans: (blocked: boolean) => void;
}

const WAYS = [
  { id: "quick", label: "핵심만 빠르게" },
  { id: "forum", label: "토론 지켜보기" },
] as const;

/** 시작하는 한 곳. 결과만 볼지, 토론을 지켜볼지 먼저 고른다. */
export function SessionCreatorModal(props: SessionCreatorModalProps) {
  const { presets, account, analyses, busy, onOpenPlans } = props;
  const hosted = account?.hosted ?? false;
  const [way, setWay] = useState<(typeof WAYS)[number]["id"]>(hosted ? "quick" : "forum");
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<Analysis | null>(null);
  const draft = useForumDraft(presets, hosted);

  const quick = way === "quick";
  const paid = hosted && (quick || draft.value.engine === "hosted");
  const cost = account ? (quick ? account.costs.quick : account.costs.forum) : 0;
  const left = account?.allowance.left ?? 0;
  const short = paid && left < cost;
  const ready = quick ? hosted && question.trim() !== "" : draft.ready;

  const analyze = async () => {
    if (!ready || busy) return;
    if (short) return onOpenPlans(true);
    const made = await props.onAnalyze(question.trim());
    if (made) setResult(made);
  };
  const create = async () => {
    if (!ready || busy) return;
    if (await props.onCreate(draft.value)) props.onClose();
  };

  if (result) {
    return (
      <Dialog
        key="result"
        title={result.decision.topic}
        eyebrow="분석 결과"
        onClose={props.onClose}
        actions={
          <button type="button" onClick={() => setResult(null)} className="btn">
            다른 결정 비교하기
          </button>
        }
      >
        <DecisionView decision={result.decision} />
      </Dialog>
    );
  }

  return (
    <Dialog
      key="form"
      title="새로 시작하기"
      onClose={props.onClose}
      actions={
        <div className="flex w-full flex-wrap items-center justify-end gap-x-4 gap-y-2">
          {paid ? (
            <button
              type="button"
              onClick={() => onOpenPlans(short)}
              className={`btn btn-plain tabular-nums ${short ? "text-alert" : ""}`}
            >
              {quick ? "이용량" : "시작할 때 이용량"} {cost} · 남은 양 {left}
            </button>
          ) : quick || !account ? null : (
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
              내 AI로 쓰는 방법
            </button>
          ) : quick && short ? (
            <button
              type="button"
              onClick={() => onOpenPlans(true)}
              className="btn btn-primary w-full sm:w-auto"
            >
              이어 쓰는 방법 보기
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
                  <span className="animate-breathe">전문가들이 검토하는 중…</span>
                ) : (
                  "분석하기"
                )
              ) : busy ? (
                "만드는 중"
              ) : (
                "포럼 만들기"
              )}
            </button>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-7">
        <Segmented
          label="시작하는 방식"
          options={WAYS}
          value={way}
          onChange={setWay}
          disabled={busy}
        />
        {quick ? (
          <QuickAnalysisForm
            topic={question}
            hosted={hosted}
            analyses={analyses}
            onTopicChange={setQuestion}
            onSubmit={() => void analyze()}
            onOpen={setResult}
          />
        ) : (
          <ForumForm
            draft={draft}
            presets={presets}
            hosted={hosted}
            renderPreview={props.renderPreview}
            onSubmit={() => void create()}
          />
        )}
      </div>
    </Dialog>
  );
}
