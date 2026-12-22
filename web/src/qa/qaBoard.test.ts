import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type QaBoardItem, QUESTION_KINDS } from "../protocol/forum";
import { buildQaBoardRanking } from "./ranking";

const itemArb = (id: string): fc.Arbitrary<QaBoardItem> =>
  fc.record({
    id: fc.constant(id),
    kind: fc.constantFrom(...QUESTION_KINDS),
    prompt: fc.constant(`prompt-${id}`),
    upvotes: fc.integer({ min: 0, max: 20 }),
    status: fc.constantFrom("open", "answered", "deferred", "merged"),
    contributions: fc.array(
      fc.record({
        id: fc.constant("c"),
        author_id: fc.constant("u"),
        kind: fc.constant("experience"),
        body: fc.constant("b"),
      }),
      { maxLength: 5 },
    ),
  });

describe("forum_002 qaBoard ranking", () => {
  it("is permutation-independent, puts deferred then merged last, and preserves all items", async () => {
    await fc.assert(
      fc.property(
        fc
          .integer({ min: 0, max: 8 })
          .chain((n) => fc.tuple(...Array.from({ length: n }, (_, i) => itemArb(`qa-${i}`)))),
        fc.integer({ min: 0, max: 100 }),
        (items, seed) => {
          const reversed = [...items].reverse();
          const rotated =
            items.length > 0
              ? [...items.slice(seed % items.length), ...items.slice(0, seed % items.length)]
              : items;

          const baseRank = buildQaBoardRanking(items);
          const revRank = buildQaBoardRanking(reversed);
          const rotRank = buildQaBoardRanking(rotated);

          const baseIds = baseRank.map((i) => i.id);
          expect(revRank.map((i) => i.id)).toEqual(baseIds);
          expect(rotRank.map((i) => i.id)).toEqual(baseIds);
          expect(new Set(baseIds)).toEqual(new Set(items.map((i) => i.id)));

          const order = baseRank.map(({ status }) =>
            status === "merged" ? "3-merged" : status === "deferred" ? "2-deferred" : "1-live",
          );
          expect(order).toEqual([...order].sort());
        },
      ),
    );
  });
});
