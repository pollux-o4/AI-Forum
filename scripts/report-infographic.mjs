#!/usr/bin/env node
// 작업 결과·아키텍처·검증 지표를 HTML 인포그래픽 보고서로 생성하는 진입점.
import { pathToFileURL } from "node:url";
import { runCli } from "./report/cli.mjs";

export {
  collectGitSummary,
  collectReportData,
  extractPlanMilestones,
  extractSchemaStats,
  extractSqliteTables,
  runVerificationChecks,
} from "./report/collect.mjs";
export { classifyLayer, escapeHtml } from "./report/metrics.mjs";
export { renderArtifactHtml } from "./report/render-artifact.mjs";
export { renderInlineHtml } from "./report/render-inline.mjs";
export { renderStandaloneHtml } from "./report/render-standalone.mjs";

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
