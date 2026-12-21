import { describe, expect, it } from "vitest";
import {
  CONTRIBUTION_KINDS,
  mergeQaItemsLocal,
  type QaBoardItem,
  QUESTION_KINDS,
} from "../protocol/forum";
import {
  buildQaBoardRanking,
  CONTRIBUTION_KIND_LABELS,
  formatQaContributionCount,
  QaBoard,
  QUESTION_KIND_LABELS,
} from "./QaBoard";

describe("forum_002 qaBoard helpers", () => {
  it("defines labels for all 3 QuestionKinds and all 5 ContributionKinds", () => {
    expect(QUESTION_KINDS).toHaveLength(3);
    for (const kind of QUESTION_KINDS) {
      expect(QUESTION_KIND_LABELS[kind]).toBeTruthy();
    }

    expect(CONTRIBUTION_KINDS).toHaveLength(5);
    for (const kind of CONTRIBUTION_KINDS) {
      expect(CONTRIBUTION_KIND_LABELS[kind]).toBeTruthy();
    }
    expect(typeof QaBoard).toBe("function");
  });

  it("orders by upvotes desc, contribution richness desc, and pushes deferred items to the bottom", () => {
    const items: QaBoardItem[] = [
      {
        id: "qa-deferred",
        kind: "follow_up",
        prompt: "보류된 질문",
        upvotes: 20,
        status: "deferred",
        contributions: [],
      },
      {
        id: "qa-tie-less",
        kind: "counter_opinion",
        prompt: "동점(기여 1건)",
        upvotes: 5,
        status: "open",
        contributions: [{ id: "c1", author_id: "u1", kind: "experience", body: "경험 1" }],
      },
      {
        id: "qa-tie-more",
        kind: "deeper_question",
        prompt: "동점(기여 2건)",
        upvotes: 5,
        status: "open",
        contributions: [
          { id: "c2", author_id: "u2", kind: "alternative", body: "대안 1" },
          { id: "c3", author_id: "u3", kind: "heuristic", body: "휴리스틱 1" },
        ],
      },
      {
        id: "qa-top",
        kind: "deeper_question",
        prompt: "최상위 질문",
        upvotes: 9,
        status: "open",
        contributions: [],
      },
    ];

    const ranked = buildQaBoardRanking(items);
    expect(ranked.map((item) => item.id)).toEqual([
      "qa-top",
      "qa-tie-more",
      "qa-tie-less",
      "qa-deferred",
    ]);
  });

  it("merges duplicate items while preserving unique contributions and summing upvotes", () => {
    const target: QaBoardItem = {
      id: "qa-1",
      kind: "deeper_question",
      prompt: "대표 질문",
      upvotes: 4,
      status: "open",
      contributions: [
        { id: "c-shared", author_id: "u1", kind: "experience", body: "공통 경험" },
        { id: "c-1", author_id: "u2", kind: "social_convention", body: "사회 통념" },
      ],
    };
    const source: QaBoardItem = {
      id: "qa-2",
      kind: "counter_opinion",
      prompt: "중복 질문",
      upvotes: 3,
      status: "open",
      contributions: [
        { id: "c-shared", author_id: "u1", kind: "experience", body: "공통 경험" },
        { id: "c-2", author_id: "u3", kind: "belief", body: "관념" },
      ],
    };

    const merged = mergeQaItemsLocal(target, source);
    expect(merged.upvotes).toBe(7);
    expect(merged.merged_from).toEqual(["qa-2"]);
    expect(merged.contributions?.map((c) => c.id)).toEqual(["c-shared", "c-1", "c-2"]);
  });

  it("formats empty and populated contribution counts accurately", () => {
    const empty: QaBoardItem = {
      id: "qa-empty",
      kind: "follow_up",
      prompt: "빈 기여",
      upvotes: 0,
    };
    const populated: QaBoardItem = {
      id: "qa-pop",
      kind: "deeper_question",
      prompt: "기여 있음",
      upvotes: 2,
      contributions: [
        { id: "c1", author_id: "u1", kind: "experience", body: "경험" },
        { id: "c2", author_id: "u2", kind: "alternative", body: "대안" },
      ],
    };

    expect(formatQaContributionCount(empty)).toBe("기여 없음");
    expect(formatQaContributionCount(populated)).toBe("기여 2건");
  });
});
