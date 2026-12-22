// 배우 머리 위 픽셀 말풍선(TWIN-001): 지금 무엇을 하는지 글 없이 알려 준다.
import type { CharacterActionState } from "../../protocol/forum";
import type { PixelBrush, RGB } from "../raster/surface";

interface Emote {
  glyph: readonly string[];
  ink: RGB;
  paper: RGB;
}

const PAPER: RGB = [248, 250, 252];
const INK: RGB = [30, 34, 54];

/** 듣기·메모처럼 조용한 상태는 표시하지 않아야 중요한 신호가 눈에 띈다. */
const EMOTES: Partial<Record<CharacterActionState, Emote>> = {
  rebuttal_ready: {
    glyph: ["..#..", "..#..", "..#..", ".....", "..#.."],
    ink: PAPER,
    paper: [225, 55, 78],
  },
  raising_hand: {
    glyph: ["#.#.#", "#.#.#", "#####", "#####", ".###."],
    ink: INK,
    paper: [253, 224, 120],
  },
  thinking: { glyph: [".###.", "...#.", "..#..", ".....", "..#.."], ink: INK, paper: PAPER },
  applauding: {
    glyph: [".#.#.", "#####", "#####", ".###.", "..#.."],
    ink: PAPER,
    paper: [16, 158, 110],
  },
};

function drawBubble(body: PixelBrush, x: number, y: number, w: number, paper: RGB): void {
  body.fillRect(x, y + 1, w, 7, INK);
  body.fillRect(x + 1, y, w - 2, 9, INK);
  body.fillRect(x + 1, y + 1, w - 2, 7, paper);
  body.fillRect(x + 1, y + 9, 3, 1, INK);
  body.setPx(x + 2, y + 8, paper);
  body.setPx(x + 1, y + 10, INK);
}

export function drawEmote(
  body: PixelBrush,
  glow: PixelBrush,
  state: CharacterActionState,
  x: number,
  y: number,
  t: number,
): void {
  if (state === "speaking") {
    drawBubble(body, x, y, 13, PAPER);
    for (let i = 0; i < 3; i += 1) {
      const hop = Math.floor(t * 5) % 4 === i ? 1 : 0;
      body.fillRect(x + 3 + i * 3, y + 4 - hop, 2, 2, INK);
    }
    glow.fillRect(x + 1, y + 1, 11, 7, PAPER, 60);
    return;
  }
  const emote = EMOTES[state];
  if (!emote) return;
  const top = y + (Math.sin(t * 3) > 0.3 ? 1 : 0);
  drawBubble(body, x, top, 9, emote.paper);
  emote.glyph.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx += 1) {
      if (row[dx] === "#") body.setPx(x + 2 + dx, top + 2 + dy, emote.ink);
    }
  });
}
