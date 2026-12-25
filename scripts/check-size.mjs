#!/usr/bin/env node
// 화면마다 처음 받는 양의 상한(PERF-001). 받을 파일의 목록은 배포할 HTML이 미리 받는 목록에서 읽어, 조각 이름이 바뀌어도 빠뜨리지 않는다.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

/**
 * gzip kB. 지금 값에 5%쯤 여유를 둔 값이다. 사용자가 기다리는 것은 화면마다의 양이고,
 * 합계는 첫 그림 뒤에 받는 조각까지 더한 값이라 조각을 뒤로 미루면 조금 는다.
 */
const LIMITS = {
  "/": 22.5,
  "/login": 18,
  "/room": 27.6,
  "/session": 52,
  style: 10.2,
  total: 120,
};

export function sizesOf(dist) {
  const html = fs.readFileSync(path.join(dist, "index.html"), "utf8");
  const weigh = (file) => gzipSync(fs.readFileSync(path.join(dist, file)), { level: 9 }).length;
  const sum = (files) => files.reduce((total, file) => total + weigh(file), 0) / 1000;
  const screens = JSON.parse(html.match(/\]=(\[\[.*?\]\])\.find/)?.[1] ?? "[]");
  const entry = html.match(/src="\/(assets\/[^"]+\.js)"/)?.[1];
  const style = html.match(/href="\/(assets\/[^"]+\.css)"/)?.[1];
  if (!entry || !style || screens.length === 0) throw new Error("index.html에서 받을 파일을 찾지 못했다");
  const all = fs.readdirSync(dist, { recursive: true }).filter((file) => /\.(js|css)$/.test(file));
  return {
    ...Object.fromEntries(screens.map(([at, files]) => [at, sum([entry, ...files])])),
    style: sum([style]),
    total: sum(all),
  };
}

export function overBudget(sizes, limits = LIMITS) {
  return Object.keys({ ...sizes, ...limits }).filter((key) => !(sizes[key] <= limits[key]));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sizes = sizesOf(path.resolve(import.meta.dirname, "../internal/webui/dist"));
  for (const [key, size] of Object.entries(sizes)) {
    console.log(`${key.padEnd(9)} ${size.toFixed(2).padStart(7)} / ${LIMITS[key] ?? "상한 없음"} kB`);
  }
  const over = overBudget(sizes);
  if (over.length > 0) {
    console.error(`용량 상한을 넘었거나 상한이 없다: ${over.join(", ")}`);
    process.exitCode = 1;
  }
}
