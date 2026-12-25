#!/usr/bin/env node
// 실제 서버를 돌려 포럼 한 판을 녹화한다. 스토리의 데이터는 모두 여기서 나온다(OPS-003).
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";

const BINARY = path.resolve(import.meta.dirname, "../../bin/aiforum");
const OUTPUT = path.join(import.meta.dirname, "recording.json");
const MAX_STEPS = 40;

const dir = await mkdtemp(path.join(tmpdir(), "aiforum-record-"));
const app = spawn(
  BINARY,
  ["--addr", "127.0.0.1:0", "--pace", "1ms", "--db", path.join(dir, "forum.db")],
  { stdio: ["ignore", "ignore", "pipe"] },
);
try {
  const base = await new Promise((resolve, reject) => {
    app.once("error", reject);
    app.once("exit", () => reject(new Error("서버가 뜨지 않았다. 먼저 mise run build")));
    createInterface({ input: app.stderr }).on("line", (line) => {
      const address = line.match(/listening on (\S+)$/)?.[1];
      if (address) resolve(`http://${address}/api`);
    });
  });
  // 계정을 먼저 열고, 그 열쇠로 이어서 부른다.
  const opened = await fetch(`${base}/account`);
  const cookie = opened.headers.getSetCookie()[0].split(";")[0];
  const call = async (method, url, body) => {
    const response = await fetch(base + url, {
      method,
      body: body && JSON.stringify(body),
      headers: { "content-type": "application/json", cookie },
    });
    if (!response.ok) throw new Error(`${method} ${url}: ${response.status}`);
    return response.json();
  };
  const frameOf = ({ session, stage_events, points, qa_items }) => ({
    status: session.status,
    phase: session.current_phase_index,
    stage: session.current_stage,
    events: stage_events?.length ?? 0,
    points: points ?? [],
    answered: (qa_items ?? []).filter((item) => item.status === "answered").map(({ id }) => id),
  });

  const { starters } = await call("GET", "/home");
  // 한 장면씩 떠야 하므로 자동 진행을 끄고 녹화한다.
  const draft = await call("POST", "/sessions", {
    preset_id: starters[0].id,
    engine: "demo",
    control_mode: "manual_intervention",
  });
  const id = draft.session.id;
  const frames = [frameOf(draft)];
  await call("POST", `/sessions/${id}/start`);
  let last = draft;
  while (last.session.status !== "completed") {
    if (frames.length > MAX_STEPS) throw new Error("포럼이 끝나지 않는다");
    last = await call("POST", `/sessions/${id}/step`);
    frames.push(frameOf(last));
  }

  // 질문은 질의응답 단계에서 생기므로 그 단계까지 진행한 뒤 답을 받는다.
  let other = await call("POST", "/sessions", {
    preset_id: starters[0].id,
    engine: "demo",
    control_mode: "manual_intervention",
  });
  const qa = `/sessions/${other.session.id}`;
  await call("POST", `${qa}/start`);
  for (let steps = 0; !other.qa_items?.length; steps++) {
    if (steps >= MAX_STEPS) throw new Error("질문이 생기지 않는다");
    other = await call("POST", `${qa}/step`);
  }
  const { answer } = await call("POST", `${qa}/qa/${other.qa_items[0].id}/answer`, {});
  const { stage_events } = await call("GET", `${qa}/snapshot`);
  const answerEvent = stage_events.findLast((event) => event.speech_act === "answer");

  const recording = { starters, draft, last, frames, answer, answerEvent };
  await writeFile(OUTPUT, `${JSON.stringify(recording, null, 2)}\n`);
  console.log(`녹화 완료: 장면 ${frames.length}개, 발언 ${last.stage_events.length}개`);
} finally {
  app.kill();
  await rm(dir, { recursive: true, force: true });
}
