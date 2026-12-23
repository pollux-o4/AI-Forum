#!/usr/bin/env node
// Fly.io 초기 배포 도우미(OPS-004): 외부 의존성 없이 Node 내장 모듈만 사용한다.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";

const REGION = "nrt";
const VOLUME_NAME = "data";
const VOLUME_SIZE_GB = 1;
const ESTIMATED_MONTHLY_COST =
  "기계(shared-cpu-1x 256MB) 약 $2.87 + 볼륨 1GB $0.15 (2026-12 공식 가격)";

export function isValidAppName(name) {
  return typeof name === "string" && /^[a-z0-9][a-z0-9-]{0,28}[a-z0-9]$/.test(name);
}

export function buildSetupPlan({ appName, existingApps = [], existingVolumes = [] }) {
  return {
    createApp: !existingApps.includes(appName),
    createVolume: !existingVolumes.includes(VOLUME_NAME),
  };
}

export function formatSecretsInput(entries) {
  return Object.entries(entries)
    .filter(([, value]) => typeof value === "string" && value.trim() !== "")
    .map(([key, value]) => `${key}=${value.trim()}`)
    .join("\n");
}

function defaultAppName() {
  return `ai-forum-${randomBytes(2).toString("hex")}`;
}

function run(cmd, args, { input, capture = false } = {}) {
  const res = spawnSync(cmd, args, {
    input,
    encoding: "utf8",
    stdio: [input !== undefined ? "pipe" : "inherit", capture ? "pipe" : "inherit", "inherit"],
  });
  return res;
}

function checkCommand(cmd) {
  const res = spawnSync(cmd, ["version"], { encoding: "utf8", stdio: "ignore" });
  return !res.error && res.status === 0;
}

function listApps() {
  const res = run("flyctl", ["apps", "list", "--json"], { capture: true });
  if (res.status !== 0) return [];
  try {
    return JSON.parse(res.stdout)
      .map((a) => a.Name || a.name)
      .filter(Boolean);
  } catch {
    return [];
  }
}

function listVolumes(appName) {
  const res = run("flyctl", ["volumes", "list", "--app", appName, "--json"], { capture: true });
  if (res.status !== 0) return [];
  try {
    return JSON.parse(res.stdout)
      .map((v) => v.name)
      .filter(Boolean);
  } catch {
    return [];
  }
}

function updateFlyTomlApp(appName) {
  const tomlPath = new URL("../fly.toml", import.meta.url);
  const content = readFileSync(tomlPath, "utf8");
  const updated = content.replace(/^app\s*=\s*".*"/m, `app = "${appName}"`);
  if (updated !== content) {
    writeFileSync(tomlPath, updated);
  }
}

async function main() {
  if (!checkCommand("flyctl")) {
    console.error("flyctl이 설치되어 있지 않습니다. 먼저 `mise use -g flyctl` 등으로 설치하세요.");
    process.exit(1);
  }

  const whoami = run("flyctl", ["auth", "whoami"], { capture: true });
  if (whoami.status !== 0) {
    console.error(
      "Fly.io에 로그인되어 있지 않습니다. `flyctl auth login`을 실행한 뒤 다시 시도하세요.",
    );
    process.exit(1);
  }

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const suggested = defaultAppName();
    const rawName = (await rl.question(`Fly 앱 이름 [${suggested}]: `)).trim();
    const appName = rawName || suggested;
    if (!isValidAppName(appName)) {
      console.error(`앱 이름 형식이 올바르지 않습니다: "${appName}" (소문자·숫자·하이픈, 2~30자)`);
      process.exit(1);
    }

    const existingApps = listApps();
    const existingVolumes = existingApps.includes(appName) ? listVolumes(appName) : [];
    const plan = buildSetupPlan({ appName, existingApps, existingVolumes });

    if (plan.createApp || plan.createVolume) {
      console.log(`월 예상 비용: ${ESTIMATED_MONTHLY_COST}`);
      const ok = (await rl.question("앱/볼륨 생성을 진행할까요? (y/N): ")).trim().toLowerCase();
      if (ok !== "y") {
        console.log("취소했습니다.");
        return;
      }
    }

    if (plan.createApp) {
      const res = run("flyctl", ["apps", "create", appName]);
      if (res.status !== 0) process.exit(res.status ?? 1);
    } else {
      console.log(`앱 "${appName}"이 이미 존재합니다. 다시 만들지 않습니다.`);
    }

    if (plan.createVolume) {
      const res = run("flyctl", [
        "volumes",
        "create",
        VOLUME_NAME,
        "--app",
        appName,
        "--region",
        REGION,
        "--size",
        String(VOLUME_SIZE_GB),
        "--yes",
      ]);
      if (res.status !== 0) process.exit(res.status ?? 1);
    } else {
      console.log(`볼륨 "${VOLUME_NAME}"이 이미 존재합니다. 다시 만들지 않습니다.`);
    }

    updateFlyTomlApp(appName);

    const supabaseUrl = (await rl.question("Supabase URL (건너뛰려면 Enter): ")).trim();
    const supabaseKey = supabaseUrl
      ? (await rl.question("Supabase publishable/anon key (건너뛰려면 Enter): ")).trim()
      : "";
    const secretsInput = formatSecretsInput({
      AIFORUM_SUPABASE_URL: supabaseUrl,
      AIFORUM_SUPABASE_KEY: supabaseKey,
    });
    if (secretsInput !== "") {
      const res = run("flyctl", ["secrets", "import", "--app", appName], {
        input: `${secretsInput}\n`,
      });
      if (res.status !== 0) process.exit(res.status ?? 1);
    }

    const deployRes = run("flyctl", ["deploy", "--remote-only", "--ha=false", "--app", appName]);
    if (deployRes.status !== 0) process.exit(deployRes.status ?? 1);

    const enableGh = (
      await rl.question("GitHub 자동 배포(FLY_API_TOKEN, FLY_APP)를 설정할까요? (y/N): ")
    )
      .trim()
      .toLowerCase();
    if (enableGh === "y") {
      if (!checkCommand("gh")) {
        console.error(
          "gh CLI가 설치되어 있지 않습니다. 수동으로 FLY_API_TOKEN과 FLY_APP을 설정하세요.",
        );
        process.exit(1);
      }
      const tokenRes = run("flyctl", ["tokens", "create", "deploy", "--app", appName], {
        capture: true,
      });
      if (tokenRes.status !== 0 || !tokenRes.stdout.trim()) {
        console.error("Fly deploy 토큰 생성에 실패했습니다.");
        process.exit(1);
      }
      const secretRes = run("gh", ["secret", "set", "FLY_API_TOKEN"], {
        input: tokenRes.stdout.trim(),
      });
      if (secretRes.status !== 0) process.exit(secretRes.status ?? 1);
      const varRes = run("gh", ["variable", "set", "FLY_APP", "--body", appName]);
      if (varRes.status !== 0) process.exit(varRes.status ?? 1);
      console.log(`GitHub 자동 배포를 설정했습니다 (FLY_APP=${appName}).`);
    }
  } finally {
    rl.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
