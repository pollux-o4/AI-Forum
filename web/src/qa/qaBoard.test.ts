import * as fc from "fast-check";
import { expect, it } from "vitest";
import { QA_ITEM_STATUSES, type QaBoardItem } from "../protocol/forum";
import { buildQaBoardRanking } from "./ranking";

const ORDER = ["answering", "answered", "open", "deferred", "merged"];

const board = fc
  .uniqueArray(
    fc.record({
      id: fc.integer({ min: 0, max: 99 }).map((n) => `qa-${n}`),
      status: fc.constantFrom(...QA_ITEM_STATUSES),
      upvotes: fc.integer({ min: 0, max: 5 }),
      day: fc.integer({ min: 10, max: 28 }),
    }),
    { selector: ({ id }) => id, maxLength: 8 },
  )
  .map((rows) =>
    rows.map(
      ({ day, ...row }): QaBoardItem => ({
        ...row,
        kind: "deeper_question",
        prompt: row.id,
        answer:
          row.status === "answered"
            ? ({ answered_at: `2026-01-${day}T00:00:00Z` } as QaBoardItem["answer"])
            : undefined,
      }),
    ),
  );

it("forum_002 답하는 중 → 최근 답변 → 추천이 많은 질문 순서이고, 받은 순서에 흔들리지 않는다", () => {
  fc.assert(
    fc.property(
      board.chain((items) =>
        fc.record({
          items: fc.constant(items),
          shuffled: fc.shuffledSubarray(items, { minLength: items.length }),
          answering: fc.option(fc.constantFrom(...items.map(({ id }) => id), "없는 질문")),
        }),
      ),
      ({ items, shuffled, answering }) => {
        const ranked = buildQaBoardRanking(items, answering);
        expect(buildQaBoardRanking(shuffled, answering)).toEqual(ranked);
        expect(ranked).toHaveLength(items.length);
        const place = ({ id, status = "open" }: QaBoardItem) =>
          ORDER.indexOf(id === answering ? "answering" : status);
        ranked.slice(1).forEach((item, index) => {
          const above = ranked[index];
          expect(place(above)).toBeLessThanOrEqual(place(item));
          if (place(above) !== place(item)) return;
          const answeredAt = ({ answer }: QaBoardItem) => answer?.answered_at ?? "";
          if (item.status === "answered") expect(answeredAt(above) >= answeredAt(item)).toBe(true);
          else expect(above.upvotes).toBeGreaterThanOrEqual(item.upvotes);
        });
      },
    ),
  );
});
