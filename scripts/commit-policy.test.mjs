import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { issueLinks, issuesToClose, messageErrors } from "./commit-policy.mjs";

describe("commit-policy", () => {
  it("accepts noun-ending Korean subjects and valid trailers", () => {
    assert.deepEqual(messageErrors("docs(release): squash 출시 규칙 정의"), []);
    assert.deepEqual(messageErrors("feat(stage): 픽셀 무대 초기화\n\nCloses: #12"), []);
    assert.deepEqual(messageErrors("fix(server): SPA fallback 경로 보정\n\nIssue: none"), []);
    assert.deepEqual(messageErrors("release: AI-Forum 0.1.0\n\n초기 릴리스"), []);
  });

  it("rejects declarative endings, non-Korean subjects, and missing issue trailers", () => {
    assert.equal(messageErrors("chore: 설정을 추가합니다").length, 1);
    assert.equal(messageErrors("chore: add config").length, 1);
    assert.equal(messageErrors("feat(stage): 픽셀 무대 초기화").length, 1);
  });

  it("extracts and deduplicates closed issues in ascending order", () => {
    const links = issueLinks("fix(qa): 정렬 보정\n\nRefs: #3\nCloses: #15");
    assert.deepEqual(links, { closes: [15], refs: [3], none: false });
    assert.deepEqual(
      issuesToClose([
        "feat(hud): 모드 토글 추가\n\nCloses: #20",
        "fix(qa): 중복 제거\n\nCloses: #4\nCloses: #20",
      ]),
      [4, 20],
    );
  });
});
