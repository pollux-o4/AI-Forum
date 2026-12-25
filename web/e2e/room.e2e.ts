// 검증: FORUM-007, FORUM-008, FORUM-009. 내 AI 방의 전체 흐름.
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import type { APIRequestContext, Page } from "@playwright/test";
import { expect, launch, test } from "./forumApp";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

interface Duty {
  id: string;
  do: string;
  ais?: { id: string; name: string }[];
  job?: { title: string };
}
interface CheckResult {
  todo: Duty[];
}

/** AI 앱이 하듯 자기 자리의 /mcp/room/{key}에 JSON-RPC로 도구를 부른다. */
async function callRoomTool<T>(
  request: APIRequestContext,
  origin: string,
  key: string,
  name: string,
  args: object = {},
) {
  const response = await request.post(`${origin}/mcp/room/${key}`, {
    data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
  });
  expect(response.ok()).toBe(true);
  const { result } = await response.json();
  expect(result.isError ?? false, JSON.stringify(result)).toBe(false);
  return JSON.parse(result.content[0].text) as T;
}

/** "기타 AI"를 이름으로 초대하고, 화면의 연결 문장에서 자리 열쇠를 읽는다. */
async function callOtherAi(page: Page, name: string) {
  await page.getByRole("button", { name: /AI 초대/ }).click();
  await page.getByRole("button", { name: "기타 AI" }).click();
  await page.getByLabel("AI 이름").fill(name);
  await page.getByRole("button", { name: "초대", exact: true }).click();
  const sentence = await page.getByText(/\/seat\/[^\s]+/).innerText();
  const key = sentence.match(/\/seat\/([^\s]+)/)?.[1];
  expect(key, `연결 문장에서 열쇠를 찾지 못했다: ${sentence}`).toBeTruthy();
  return key as string;
}

test("forum_008 예시 방에서 묻고 진행하고 확인해 끝낸다", async ({ page, appUrl }) => {
  await page.goto(`${appUrl}/room`);
  await page.getByRole("button", { name: "예시 체험" }).click();
  await page.getByLabel("요청 내용").fill("주말 나들이 장소를 정해 줘");
  await page.getByRole("button", { name: "논의 시작" }).click();
  await page.getByRole("button", { name: "추천안으로 진행" }).click();
  await page.getByRole("button", { name: "모두 확인" }).click();
  await expect(page.getByRole("status")).toContainText("완료");
});

test("forum_007 방을 오가도 적던 글이 남고 뒤로 가면 보던 방이다", async ({ page, appUrl }) => {
  await page.goto(`${appUrl}/room`);
  await page.getByRole("button", { name: "예시 체험" }).click();
  const input = page.getByLabel("요청 내용");
  await input.fill("적다 만 글");
  await page.getByRole("combobox", { name: "방 선택" }).click();
  await page.getByRole("option", { name: "+ 새 방 만들기" }).click();
  await page.getByLabel("방 이름").fill("이사");
  await page.getByRole("button", { name: "만들기", exact: true }).click();
  await expect(page).toHaveTitle(/^이사/);
  await expect(input).toBeHidden();
  await page.goBack();
  await expect(page).toHaveTitle(/^우리 방/);
  await expect(input).toHaveValue("적다 만 글");
});

test("forum_007 두 AI가 의견을 모아 추천하고 막힌 일을 넘긴다", async ({
  page,
  appUrl,
  request,
}) => {
  const origin = new URL(appUrl).origin;
  await page.goto(`${appUrl}/room`);

  const keyA = await callOtherAi(page, "하나");
  const checkA = await callRoomTool<CheckResult>(request, origin, keyA, "check_room");
  expect(checkA.todo).toEqual([]);
  await expect(page.getByRole("status")).toContainText("하나 연결 완료");
  await page.getByRole("button", { name: "방으로 이동" }).click();

  const keyB = await callOtherAi(page, "두리");
  await callRoomTool<CheckResult>(request, origin, keyB, "check_room");
  await expect(page.getByRole("status")).toContainText("두리 연결 완료");
  await page.getByRole("button", { name: "방으로 이동" }).click();

  await page.getByLabel("요청 내용").fill("새 로고 방향을 정해 줘");
  await page.getByRole("button", { name: "논의 시작" }).click();

  const opinionA = await callRoomTool<CheckResult>(request, origin, keyA, "check_room");
  const opinionB = await callRoomTool<CheckResult>(request, origin, keyB, "check_room");

  await callRoomTool(request, origin, keyA, "submit_work", {
    duty: opinionA.todo[0].id,
    gist: "단순한 글자형 로고가 낫습니다.",
  });
  await callRoomTool(request, origin, keyB, "submit_work", {
    duty: opinionB.todo[0].id,
    gist: "기하학 아이콘형 로고가 기억에 남습니다.",
  });

  // 반론(rebut) 단계를 둘 다 pass로 넘긴다.
  const rebutA = await callRoomTool<CheckResult>(request, origin, keyA, "check_room");
  const rebutB = await callRoomTool<CheckResult>(request, origin, keyB, "check_room");
  await callRoomTool(request, origin, keyA, "submit_work", {
    duty: rebutA.todo[0].id,
    pass: true,
  });
  await callRoomTool(request, origin, keyB, "submit_work", {
    duty: rebutB.todo[0].id,
    pass: true,
  });

  // 정리(organize)를 맡은 AI가 안 두 개와 할 일을 낸다.
  const afterA = await callRoomTool<CheckResult>(request, origin, keyA, "check_room");
  const afterB = await callRoomTool<CheckResult>(request, origin, keyB, "check_room");
  const briefDuty = afterA.todo[0] ?? afterB.todo[0];
  const briefKey = afterA.todo[0] ? keyA : keyB;
  expect(briefDuty?.do).toBe("organize");
  const idA = briefDuty.ais?.find((ai) => ai.name === "하나")?.id ?? "";
  const idB = briefDuty.ais?.find((ai) => ai.name === "두리")?.id ?? "";
  expect(idA && idB).toBeTruthy();

  await callRoomTool(request, origin, briefKey, "submit_work", {
    duty: briefDuty.id,
    brief: {
      criteria: [
        { id: "clarity", name: "명확함", weight: 2 },
        { id: "recall", name: "기억성", weight: 1 },
      ],
      options: [
        {
          id: "wordmark",
          title: "글자형 로고",
          summary: "읽기 쉽고 깔끔합니다.",
          scores: [
            { criterion_id: "clarity", score: 5, reason: "바로 읽힌다" },
            { criterion_id: "recall", score: 4, reason: "이름이 남는다" },
          ],
        },
        {
          id: "icon",
          title: "아이콘형 로고",
          summary: "작은 화면에서 눈에 띕니다.",
          scores: [
            { criterion_id: "clarity", score: 3, reason: "익숙해져야 한다" },
            { criterion_id: "recall", score: 3, reason: "보통이다" },
          ],
        },
      ],
      jobs: {
        wordmark: [{ to: idA, title: "글자형 시안 만들기", done_when: "시안 1개 제출" }],
        icon: [{ to: idB, title: "아이콘형 시안 만들기", done_when: "시안 1개 제출" }],
      },
    },
  });

  // 새로고침 없이 추천이 나타난다.
  await expect(page.getByRole("heading", { name: "글자형 로고" })).toBeVisible();
  await page.getByRole("button", { name: "다른 안과 비교" }).click();
  await page.getByRole("button", { name: /아이콘형 로고/ }).click();
  await expect(page.getByText("선택한 안 아이콘형 로고")).toBeVisible();

  // 맡은 AI(두리)가 blocked로 알리면 다른 AI(하나)에게 넘긴다.
  const jobB = await callRoomTool<CheckResult>(request, origin, keyB, "check_room");
  expect(jobB.todo[0]?.job?.title).toBe("아이콘형 시안 만들기");
  await callRoomTool(request, origin, keyB, "submit_work", {
    duty: jobB.todo[0].id,
    blocked: true,
    gist: "참고 이미지가 필요합니다.",
  });
  await expect(page.getByText("도움 필요")).toBeVisible();
  await page.getByRole("button", { name: "담당 변경" }).click();
  await page
    .getByRole("list", { name: "새 담당 AI" })
    .getByRole("button", { name: "하나" })
    .click();

  const jobA = await callRoomTool<CheckResult>(request, origin, keyA, "check_room");
  expect(jobA.todo.map((d) => d.job?.title)).toContain("아이콘형 시안 만들기");
});

test("forum_009 forum_011 로그인으로 보관한 방을 다른 기기에서 열고, 계정을 삭제하면 로그인 제공자에서도 지운다", async ({
  browser,
}) => {
  const challenges = new Map<string, string>();
  const deleted: string[] = [];
  const authServer = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/auth/v1/authorize") {
      const redirectTo = url.searchParams.get("redirect_to") ?? "";
      const challenge = url.searchParams.get("code_challenge") ?? "";
      const code = `code-${challenges.size + 1}`;
      challenges.set(code, challenge);
      const back = new URL(redirectTo);
      back.searchParams.set("code", code);
      res.writeHead(302, { Location: back.toString() });
      res.end();
      return;
    }
    if (url.pathname === "/auth/v1/token" && req.method === "POST") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const { auth_code: code, code_verifier: verifier } = JSON.parse(raw);
      const expected = challenges.get(code);
      const actual = createHash("sha256").update(verifier).digest("base64url");
      if (!expected || expected !== actual) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "invalid_grant" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ user: { id: "user-kakao-1", email: "user@example.com" } }));
      return;
    }
    if (url.pathname.startsWith("/auth/v1/admin/users/")) {
      if (req.method === "DELETE" && req.headers.apikey === "sb_secret_test") {
        deleted.push(url.pathname.split("/").at(-1) ?? "");
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ identities: [] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((resolve) => authServer.listen(0, "127.0.0.1", resolve));
  const authPort = (authServer.address() as AddressInfo).port;

  const dir = await mkdtemp(path.join(tmpdir(), "aiforum-auth-e2e-"));
  const app = await launch(path.join(dir, "forum.db"), {
    AIFORUM_SUPABASE_URL: `http://127.0.0.1:${authPort}`,
    AIFORUM_SUPABASE_KEY: "test",
    AIFORUM_SUPABASE_SECRET_KEY: "sb_secret_test",
  });

  try {
    const ctx1 = await browser.newContext();
    const page1 = await ctx1.newPage();
    await page1.goto(`${app.url}/room`);
    const key = await callOtherAi(page1, "보관할 AI");
    expect(key).toBeTruthy();
    await page1.getByRole("button", { name: "방으로 이동" }).click();

    await page1.getByRole("link", { name: "계정에 저장" }).click();
    await page1.getByRole("link", { name: "카카오로 계속하기" }).click();
    await expect(page1.getByText("로그인했어요.", { exact: false })).toBeVisible();
    await ctx1.close();

    const ctx2 = await browser.newContext();
    const page2 = await ctx2.newPage();
    await page2.goto(`${app.url}/room`);
    await page2.getByRole("link", { name: "기존 계정으로 로그인" }).click();
    await page2.getByRole("link", { name: "카카오로 계속하기" }).click();
    await expect(page2.getByRole("button", { name: /보관할 AI/ })).toBeVisible();

    await page2.goto(`${app.url}/login#delete`);
    const dialog = page2.getByRole("dialog", { name: "계정 삭제" });
    await dialog.getByRole("checkbox").check();
    await dialog.getByRole("button", { name: "계정 삭제" }).click();
    await expect(page2.getByText("계정을 삭제했어요.")).toBeVisible();
    await expect.poll(() => deleted).toEqual(["user-kakao-1"]);
    await ctx2.close();
  } finally {
    await app.stop();
    authServer.close();
    await rm(dir, { recursive: true });
  }
});
