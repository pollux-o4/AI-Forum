// 출시 커밋(main squash)과 그 병합 PR을 다룬다. 출시 관문과 이슈 해소가 같은 규칙을 쓴다(OPS-001).
import { execFileSync } from "node:child_process";

export function gh(apiPath) {
  return JSON.parse(execFileSync("gh", ["api", apiPath], { encoding: "utf8" }));
}

function git(args, cwd) {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

export function mergedReleasePr(repo, sha) {
  return gh(`repos/${repo}/commits/${sha}/pulls`).find(
    (pr) => pr.merged_at && pr.base.ref === "main",
  );
}

export function hasCommit(rev) {
  try {
    git(["cat-file", "-e", `${rev}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

export function ensurePrHead(pr) {
  if (!hasCommit(pr.head.sha)) {
    execFileSync("git", ["fetch", "--no-tags", "origin", `refs/pull/${pr.number}/head`], {
      stdio: "inherit",
    });
  }
}

// squash 출시는 dev 커밋을 main 조상으로 만들지 않아 main..dev에 이전 출시분이 쌓인다.
// 이전 출시 PR 머리에서 이번 출시 PR 머리까지를 이번 출시분으로 한정한다.
export function previousReleaseBase(repo, releaseSha) {
  const parent = git(["rev-parse", `${releaseSha}^1`]).trim();
  const previous = mergedReleasePr(repo, parent);
  if (!previous) return parent;
  ensurePrHead(previous);
  return previous.head.sha;
}

export function commitMessages(base, head, cwd) {
  return git(["log", "-z", "--format=%B", `${base}..${head}`], cwd)
    .split("\0")
    .map((message) => message.trim())
    .filter(Boolean);
}
