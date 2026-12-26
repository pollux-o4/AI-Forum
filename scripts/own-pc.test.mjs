import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("own-pc/update.sh", import.meta.url));
const BUILD = "aiforum-v1.2.3-linux-amd64";
const APP = ".local/opt/ai-forum";
const DATA = ".local/share/ai-forum";
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

/** 가짜 PC 하나. 실행 파일의 글이 "good"으로 시작하면 켜지고, 켜질 때마다 데이터에 흔적을 남긴다. */
async function pc(t, { build, digest = sha256(build), processes = 1, fresh = false }) {
  const root = mkdtempSync(join(tmpdir(), "own-pc-"));
  const at = (...path) => join(root, ...path);
  for (const dir of [APP, DATA, "bin", "cgroup"]) mkdirSync(at(dir), { recursive: true });
  writeFileSync(at(`${APP}/aiforum`), "good old");
  if (!fresh) writeFileSync(at(`${DATA}/aiforum.db`), "rooms");
  writeFileSync(at("cgroup/cgroup.procs"), "1\n".repeat(processes));
  writeFileSync(
    at("bin/systemctl"),
    `#!/bin/bash
echo "$2" >> ${at("calls")}
case $2 in
  show) echo / ;;
  start) printf ' %s' "$(<${at(`${APP}/aiforum`)})" >> ${at(`${DATA}/aiforum.db`)} ;;
esac`,
  );
  chmodSync(at("bin/systemctl"), 0o755);

  const downloads = [];
  const asked = new Set();
  const server = createServer((req, res) => {
    if (req.url === "/api/health") {
      const up = readFileSync(at(`${APP}/aiforum`), "utf8").startsWith("good");
      return res.writeHead(up ? 200 : 503).end('{"app":"ai-forum"}');
    }
    if (req.url.startsWith("/own-pc.sha256?") && build) {
      asked.add(req.url);
      return res.end(`${digest}  ${BUILD}\n`);
    }
    if (req.url === `/${BUILD}`) {
      downloads.push(req.url);
      return res.end(build);
    }
    return res.writeHead(404).end();
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  t.after(() => {
    server.close();
    rmSync(root, { recursive: true });
  });
  const { port } = server.address();
  const env = {
    PATH: `${at("bin")}:${process.env.PATH}`,
    HOME: root,
    AIFORUM_PORT: String(port),
    AIFORUM_SOURCE: `http://127.0.0.1:${port}`,
    AIFORUM_CGROUPS: at("cgroup"),
    AIFORUM_TRIES: "1",
  };
  return {
    asked,
    downloads,
    finishWork: () => writeFileSync(at("cgroup/cgroup.procs"), "1\n"),
    read: (path) => readFileSync(at(path), "utf8"),
    restarts: () => existsSync(at("calls")) && /stop/.test(readFileSync(at("calls"), "utf8")),
    update: (more = {}) =>
      new Promise((done) =>
        execFile(SCRIPT, { env: { ...env, ...more } }, (error, stdout, stderr) =>
          done({ code: error?.code ?? 0, said: stdout + stderr }),
        ),
      ),
  };
}

test("ops_007 새 배포판을 적용하고, 같은 배포판은 다시 받지 않는다", async (t) => {
  const it = await pc(t, { build: "good new" });
  const first = await it.update();
  assert.equal(first.code, 0, first.said);
  assert.equal(it.read(`${APP}/aiforum`), "good new");
  assert.equal(it.read(`${APP}/aiforum.prev`), "good old");
  assert.equal(it.read(`${DATA}/before-update/aiforum.db`), "rooms");
  assert.deepEqual(await it.update(), { code: 0, said: "" });
  assert.equal(it.downloads.length, 1);
  assert.equal(it.asked.size, 2, "안내는 매번 다른 주소로 물어 저장된 옛 응답을 피한다");
});

test("ops_007 켜지지 않으면 프로그램과 데이터를 되돌리고, 그 배포판은 다시 시도하지 않는다", async (t) => {
  const it = await pc(t, { build: "broken" });
  const first = await it.update();
  assert.equal(first.code, 1, first.said);
  assert.equal(it.read(`${APP}/aiforum`), "good old");
  assert.doesNotMatch(it.read(`${DATA}/aiforum.db`), /broken/);
  assert.match(it.read(`${DATA}/failed-update/aiforum.db`), /broken/);
  assert.deepEqual(await it.update(), { code: 0, said: "" });
  assert.equal(it.downloads.length, 1);
});

test("ops_007 AI가 답하는 중이면 기다렸다가, 받아 둔 파일로 바꾼다", async (t) => {
  const it = await pc(t, { build: "good new", processes: 2 });
  assert.equal((await it.update()).code, 0);
  assert.equal(it.read(`${APP}/aiforum`), "good old");
  assert.equal(it.restarts(), false);
  it.finishWork();
  await it.update();
  assert.equal(it.read(`${APP}/aiforum`), "good new");
  assert.equal(it.downloads.length, 1);
});

test("ops_007 개발용은 AI가 답하는 중이어도, 전에 실패했어도 바로 바꾼다", async (t) => {
  const now = { AIFORUM_NOW: "1" };
  const busy = await pc(t, { build: "good new", processes: 2 });
  assert.equal((await busy.update(now)).code, 0);
  assert.equal(busy.read(`${APP}/aiforum`), "good new");
  const broken = await pc(t, { build: "broken" });
  assert.deepEqual([(await broken.update(now)).code, (await broken.update(now)).code], [1, 1]);
  assert.equal(broken.read(`${APP}/aiforum`), "good old");
});

for (const build of ["good new", "broken"]) {
  test(`ops_007 데이터가 아직 없는 첫 설치도 끝까지 간다: ${build}`, async (t) => {
    const it = await pc(t, { build, fresh: true });
    const { said } = await it.update();
    assert.doesNotMatch(said, /No such file/);
    assert.equal(it.read(`${APP}/aiforum`), build === "broken" ? "good old" : build);
  });
}

for (const [name, build, digest, code] of [
  ["파일이 안내와 다르면", "good but changed", sha256("good new"), 1],
  ["안내의 형식이 다르면", "good new", "../../etc", 1],
  ["배포판이 아직 없으면", "", undefined, 0],
]) {
  test(`ops_007 ${name} 서비스를 건드리지 않는다`, async (t) => {
    const it = await pc(t, { build, digest });
    const { code: got, said } = await it.update();
    assert.equal(got, code, said);
    assert.equal(it.read(`${APP}/aiforum`), "good old");
    assert.equal(it.restarts(), false);
  });
}
