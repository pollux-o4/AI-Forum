// `public/icon.svg` 하나로 브라우저 탭·홈 화면·설치용 아이콘을 만든다. 원본을 바꾼 뒤에 실행한다.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";

const dir = path.resolve(import.meta.dirname, "../public");
const rounded = await readFile(path.join(dir, "icon.svg"), "utf8");
// 기기가 모서리를 스스로 깎는 자리에는 바탕을 끝까지 채운다.
const square = rounded.replace(/ rx="\d+"/, "");
// 안드로이드는 가운데 80% 원 밖을 잘라 낼 수 있다.
const maskable = square.replace(
  'id="mark"',
  'id="mark" transform="translate(256 256) scale(.8) translate(-256 -256)"',
);

const browser = await chromium.launch();
const page = await browser.newPage();
async function png(svg, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
  );
  return page.screenshot({ omitBackground: true });
}

/** ICO는 PNG들 앞에 크기와 위치를 적은 목록을 붙인 파일이다. */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, data }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size, at);
    head.writeUInt8(size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(data.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map(({ data }) => data)]);
}

try {
  const tabs = [];
  for (const size of [16, 32, 48]) tabs.push({ size, data: await png(rounded, size) });
  const files = {
    "favicon.ico": ico(tabs),
    "apple-touch-icon.png": await png(square, 180),
    "icon-192.png": await png(rounded, 192),
    "icon-512.png": await png(rounded, 512),
    "icon-maskable-512.png": await png(maskable, 512),
  };
  for (const [name, data] of Object.entries(files)) await writeFile(path.join(dir, name), data);
} finally {
  await browser.close();
}
