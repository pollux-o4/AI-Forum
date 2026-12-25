// 무대 엔진으로 장소 그림을 다시 그린다. 무대의 모습을 바꾼 뒤에 실행한다(ADR-0023).
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const VENUES = ["hd2d_hall", "twilight_studio", "cyber_neon"];
const web = path.resolve(import.meta.dirname, "..");
const server = await createServer({ root: web, server: { port: 0 }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const blank = `${server.resolvedUrls.local[0]}blank`;
  await page.route(blank, (route) => route.fulfill({ contentType: "text/html", body: "" }));
  await page.goto(blank);
  for (const venue of VENUES) {
    const url = await page.evaluate(
      async (id) => (await import("/scenarios/venueArt.ts")).drawVenue(id),
      venue,
    );
    const file = path.join(web, "src/hud/venues", `${venue}.webp`);
    await writeFile(file, Buffer.from(url.split(",")[1], "base64"));
  }
} finally {
  await browser.close();
  await server.close();
}
