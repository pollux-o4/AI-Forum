// 인포그래픽 보고서 CLI 인자 파싱 및 실행기.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { collectReportData } from "./collect.mjs";
import { renderArtifactHtml } from "./render-artifact.mjs";
import { renderInlineHtml } from "./render-inline.mjs";
import { renderStandaloneHtml } from "./render-standalone.mjs";

const RENDERERS = {
  inline: renderInlineHtml,
  artifact: renderArtifactHtml,
  standalone: renderStandaloneHtml,
};

export function parseArgs(argv) {
  const opts = {
    range: "",
    goal: "goal1-foundation",
    mode: "standalone",
    verify: false,
    out: "reports/latest-report.html",
    json: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--range") opts.range = argv[++i] ?? "";
    else if (arg === "--goal") opts.goal = argv[++i] ?? opts.goal;
    else if (arg === "--mode") opts.mode = argv[++i] ?? opts.mode;
    else if (arg === "--out") opts.out = argv[++i] ?? opts.out;
    else if (arg === "--verify") opts.verify = true;
    else if (arg === "--json") opts.json = true;
    else throw new Error(`알 수 없는 옵션: ${arg}`);
  }
  return opts;
}

export function runCli(argv = process.argv.slice(2), rootDir = path.resolve(new URL("../..", import.meta.url).pathname)) {
  const opts = parseArgs(argv);
  const data = collectReportData(rootDir, opts);

  if (opts.json) {
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    return;
  }

  const render = RENDERERS[opts.mode];
  if (!render) {
    throw new Error(`지원하지 않는 --mode: ${opts.mode} (standalone | inline | artifact)`);
  }
  const html = render(data);

  if (opts.out === "-") {
    process.stdout.write(html);
    return;
  }

  const outPath = path.resolve(rootDir, opts.out);
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, html, "utf8");
  console.log(`인포그래픽 보고서 생성 완료 (${opts.mode}): ${outPath}`);
}
