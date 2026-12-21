#!/usr/bin/env node
// 커밋 메시지 규칙 SSoT(ADR-0005, OPS-001): 제목 형식과 이슈 트레일러를 커밋 훅·CI·출시 이슈 해소가 공유한다.
// 사용자에게 보이는 변경(feat·fix·perf)은 `Closes: #N`·`Refs: #N`·`Issue: none` 중 하나를 반드시 적는다.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const EXEMPT =
  /^(Merge |Revert |fixup!|squash!|release: AI-Forum \d+\.\d+\.\d+$|build\(deps(-dev)?\): )/;
const SUBJECT =
  /^(feat|fix|docs|refactor|test|chore|ci|perf|release)(\([a-z0-9-]+\))?: .*\p{Script=Hangul}/u;
const DECLARATIVE_ENDING = /(다|니다|어요|아요|해요|세요|까요)\.?\s*$/;
const NEEDS_ISSUE = /^(feat|fix|perf)(\([a-z0-9-]+\))?!?: /;
const LINK = /^(Closes|Refs): #(\d+)\s*$/gm;
const NONE = /^Issue: none\s*$/m;

/** 메시지의 이슈 연결. closes·refs는 이슈 번호 목록이다. */
export function issueLinks(message) {
  const links = { closes: [], refs: [], none: NONE.test(message) };
  for (const [, kind, number] of message.matchAll(LINK)) {
    links[kind === "Closes" ? "closes" : "refs"].push(Number(number));
  }
  return links;
}

/** 규칙 위반 사유 목록. 비어 있으면 통과다. */
export function messageErrors(message) {
  const subject = message.split(/\r?\n/, 1)[0] ?? "";
  if (EXEMPT.test(subject)) return [];
  const errors = [];
  if (!SUBJECT.test(subject) || DECLARATIVE_ENDING.test(subject)) {
    errors.push(
      `제목 형식: type(scope): 명사형 한국어 설명 (예: docs(release): 출시 규칙 정의) · 현재: ${subject}`,
    );
  }
  if (NEEDS_ISSUE.test(subject)) {
    const links = issueLinks(message);
    if (!links.none && links.closes.length + links.refs.length === 0) {
      errors.push("feat·fix·perf는 본문 끝에 `Closes: #N`·`Refs: #N`·`Issue: none` 중 하나를 적는다");
    }
  }
  return errors;
}

/** 출시로 해소할 이슈 번호(중복 제거, 오름차순). */
export function issuesToClose(messages) {
  return [...new Set(messages.flatMap((message) => issueLinks(message).closes))].sort(
    (a, b) => a - b,
  );
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" });
}

function rangeMessages(range) {
  const out = git("log", "--no-merges", "--format=%H%x00%B%x1e", range);
  return out
    .split("\x1e")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => entry.split("\x00"));
}

function report(label, errors) {
  for (const error of errors) console.error(`${label}: ${error}`);
  return errors.length === 0;
}

function main([mode, value]) {
  if (mode === "--message-file") {
    return report("커밋 메시지", messageErrors(readFileSync(value, "utf8")));
  }
  if (mode === "--range") {
    let ok = true;
    for (const [sha, message] of rangeMessages(value)) {
      ok = report(sha.slice(0, 7), messageErrors(message)) && ok;
    }
    return ok;
  }
  console.error("사용법: commit-policy.mjs --message-file <파일> | --range <A..B>");
  return false;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2)) ? 0 : 1;
}
