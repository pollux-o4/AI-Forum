import assert from "node:assert/strict";
import test from "node:test";
import { overBudget } from "./check-size.mjs";

test("perf_001 상한을 넘은 화면, 상한이 없는 새 화면, 사라진 화면을 모두 알린다", () => {
  const limits = { "/": 10, "/room": 10, "/old": 10 };
  assert.deepEqual(overBudget({ "/": 10, "/room": 10.1, "/new": 1 }, limits).sort(), [
    "/new",
    "/old",
    "/room",
  ]);
});
