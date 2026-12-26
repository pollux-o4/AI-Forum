import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const MAX_MINUTES = 5;
const DIR = new URL("../.github/workflows/", import.meta.url);

/** 워크플로의 작업마다 이름과 시간 상한. 다른 워크플로를 부르는 작업은 그쪽 작업의 상한을 따른다. */
function jobLimits(workflow) {
  const jobs = workflow.split(/^jobs:\n/m)[1].split(/^ {2}(?=[\w-]+:$)/m);
  return jobs
    .filter((job) => job.trim() && !/^ {4}uses:/m.test(job))
    .map((job) => [job.split(":", 1)[0], Number(/^ {4}timeout-minutes: (\d+)/m.exec(job)?.[1])]);
}

test(`ops_001 모든 CI 작업은 ${MAX_MINUTES}분 안에 끊긴다`, () => {
  const unbounded = readdirSync(DIR).flatMap((file) =>
    jobLimits(readFileSync(new URL(file, DIR), "utf8"))
      .filter(([, minutes]) => !(minutes <= MAX_MINUTES))
      .map(([job, minutes]) => `${file} ${job}: ${minutes}`),
  );
  assert.deepEqual(unbounded, []);
});

test("ops_001 dev 푸시는 GitHub의 시간을 쓰지 않는다", () => {
  const onDevPush = readdirSync(DIR).filter((file) => {
    const push = /^ {2}push:\n((?: {4}.*\n)*)/m.exec(readFileSync(new URL(file, DIR), "utf8"));
    return push && !/^ {4}branches: \[main\]$/m.test(push[1]);
  });
  assert.deepEqual(onDevPush, []);
});
