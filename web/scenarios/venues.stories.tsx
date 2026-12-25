import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { VENUE_ART } from "../src/hud/venueArt";
import { VENUE_CATALOG } from "../src/protocol/venue";
import { drawVenue } from "./venueArt";

const W = 96;
const H = 54;
const MAX_MEAN_DIFF = 6;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`그림을 불러오지 못했습니다: ${src}`));
    img.src = src;
  });
}

function samplePixels(img: HTMLImageElement): Uint8ClampedArray {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D 캔버스를 만들 수 없습니다.");
  ctx.drawImage(img, 0, 0, W, H);
  return ctx.getImageData(0, 0, W, H).data;
}

function meanChannelDiff(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < a.length; i += 4) {
    sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    count += 3;
  }
  return sum / count;
}

function VenueArtBoard() {
  return (
    <ul className="grid gap-4 p-4 sm:grid-cols-3">
      {VENUE_CATALOG.map((venue) => (
        <li key={venue.id} className="card flex flex-col gap-2">
          <img
            src={VENUE_ART[venue.id]}
            alt=""
            width={480}
            height={270}
            className="w-full rounded-lg"
          />
          <p className="text-sm font-medium">{venue.name}</p>
        </li>
      ))}
    </ul>
  );
}

const meta = {
  title: "토대/장소 그림",
  component: VenueArtBoard,
  parameters: { layout: "fullscreen", controls: { disable: true } },
  tags: ["!autodocs"],
} satisfies Meta<typeof VenueArtBoard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const MatchesStage: Story = {
  name: "미리 그린 그림이 무대와 같다",
  play: async () => {
    for (const venue of VENUE_CATALOG) {
      const [stored, drawn] = await Promise.all([
        loadImage(VENUE_ART[venue.id]),
        drawVenue(venue.id).then(loadImage),
      ]);
      const diff = meanChannelDiff(samplePixels(stored), samplePixels(drawn));
      await expect(diff, `${venue.id} 그림 평균 차이: ${diff.toFixed(2)}`).toBeLessThanOrEqual(
        MAX_MEAN_DIFF,
      );
    }
  },
};
