import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import {
  classifyLayer,
  collectReportData,
  extractSchemaStats,
  extractSqliteTables,
  renderArtifactHtml,
  renderInlineHtml,
  renderStandaloneHtml,
} from "./report-infographic.mjs";

const rootDir = path.resolve(new URL("..", import.meta.url).pathname);

describe("report-infographic", () => {
  it("classifies repository paths into expected Korean layers", () => {
    assert.equal(classifyLayer("schemas/forum-protocol.json"), "데이터 계약 (Schema)");
    assert.equal(classifyLayer("internal/domain/protocol.go"), "Go 도메인 코어");
    assert.equal(classifyLayer("internal/adapters/sqlite/store.go"), "SQLite 영속 어댑터");
    assert.equal(classifyLayer("web/src/protocol/forum.ts"), "TS 프로토콜");
    assert.equal(classifyLayer("cmd/aiforum/main.go"), "HTTP · WebSocket · 배선");
    assert.equal(classifyLayer("internal/app/orchestrator.go"), "Go 오케스트레이션");
    assert.equal(classifyLayer("internal/adapters/mcp/server.go"), "Mock · MCP 어댑터");
    assert.equal(classifyLayer("web/src/stage/pixelStage.ts"), "2D Pixel 무대 · 동기화");
    assert.equal(classifyLayer("web/src/qa/QaBoard.tsx"), "Q&A 보드 · Director HUD");
    assert.equal(classifyLayer("scripts/report-infographic.mjs"), "자동화 · CI");
    assert.equal(classifyLayer("specs/data/DATA-001--forum-protocol.md"), "문서 · 명세");
    assert.equal(classifyLayer("README.md"), "기타");
  });

  it("extracts schema stats and all 9 SQLite tables from the real repository", () => {
    const schema = extractSchemaStats(rootDir);
    assert.equal(schema.version, "1.0.0");
    assert.equal(schema.enumCount, 15);
    assert.equal(schema.objectCount, 20);
    assert.equal(schema.totalDefs, 35);

    const sqlite = extractSqliteTables(rootDir);
    assert.equal(sqlite.count, 9);
    assert.deepEqual(sqlite.tables, [
      "sessions",
      "participants",
      "stage_events",
      "discussion_frames",
      "issue_summaries",
      "qa_items",
      "qa_comments",
      "qa_upvotes",
      "proceedings",
    ]);
  });

  it("collects report data without triggering recursive verification", () => {
    const data = collectReportData(rootDir, { verify: false });
    assert.ok(data.git.commitCount >= 1);
    assert.ok(data.goal.milestones.length >= 3);
    assert.equal(data.checks.length, 0);
  });

  it("escapes dynamic HTML and respects inline Generative UI constraints", () => {
    const mockData = {
      generatedAt: "2026-12-21 19:00",
      goal: {
        goalDir: "goal1-foundation",
        goalTitle: "Goal 1 <script>alert(1)</script>",
        milestones: [
          {
            file: "m1-dev-infra.md",
            code: "M1",
            title: "인프라 & 품질",
            status: "done",
            deliverablesPresent: 2,
            deliverablesTotal: 2,
            deliverables: [{ path: "mise.toml", exists: true }],
          },
        ],
      },
      git: {
        branch: "dev",
        range: "origin/dev..HEAD",
        aheadCount: 3,
        commitCount: 1,
        totalFiles: 2,
        totalInsertions: 120,
        totalDeletions: 5,
        commits: [
          {
            hash: "abc1234",
            subject: 'feat(test): <img src=x> & "quoted"',
            date: "2026-12-21",
            filesChanged: 2,
            insertions: 120,
            deletions: 5,
          },
        ],
        layers: [{ layer: "Go 도메인 코어", files: 2, insertions: 120, deletions: 5 }],
      },
      schema: { version: "1.0.0", totalDefs: 34, enumCount: 14, objectCount: 20 },
      sqlite: { count: 9, tables: ["sessions", "qa_items"] },
      checks: [{ id: "go-test", label: "Go 테스트", ok: true, durationMs: 42, detail: "4 pkgs ok" }],
    };

    const inlineHtml = renderInlineHtml(mockData);
    assert.ok(inlineHtml.includes("&lt;img src=x&gt; &amp; &quot;quoted&quot;"));
    assert.ok(!inlineHtml.includes("<img src=x>"));
    for (const forbidden of ["bg-slate-", "text-white", "h-screen", "min-h-screen", "100vh", ":root"]) {
      assert.equal(inlineHtml.includes(forbidden), false, `inline HTML must not contain ${forbidden}`);
    }

    const artifactHtml = renderArtifactHtml(mockData);
    assert.ok(artifactHtml.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert.ok(!artifactHtml.includes("<script>alert(1)</script>"));
    assert.equal(artifactHtml.includes(":root"), false);

    const standaloneHtml = renderStandaloneHtml(mockData);
    assert.ok(standaloneHtml.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert.ok(!standaloneHtml.includes("gstatic.com"));
  });
});
