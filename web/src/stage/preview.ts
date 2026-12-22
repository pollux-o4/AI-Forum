// 장소 고르기 화면에 쓰는 미리보기. 실제 무대와 같은 장면 엔진으로 한 장을 그린다.
import type { CharacterActionState, Participant, VenueTheme } from "../protocol/forum";
import { PODIUM } from "./cast/blocking";
import { Troupe } from "./cast/troupe";
import { Compositor } from "./render/compositor";
import { prepareScene } from "./venues/sceneStore";

const PREVIEW_TIME = 1.6;

const extra = (id: string, role: Participant["role"]): Participant => ({
  id,
  name: id,
  role,
  perspective: { domain: "", lens: "", provocation_level: 50 },
});
const EXTRAS: readonly Participant[] = [
  extra("keynote", "keynote_speaker"),
  extra("moderator", "moderator"),
  extra("founder", "presenter"),
  extra("cto", "presenter"),
  extra("guest", "guest_panelist"),
];
const STATES: Record<string, CharacterActionState> = {
  keynote: "speaking",
  moderator: "noting",
  cto: "thinking",
};
const HEAT: Record<VenueTheme, number> = {
  hd2d_hall: 0.65,
  twilight_studio: 0.72,
  cyber_neon: 0.86,
};

const cache = new Map<VenueTheme, Promise<string>>();
let compositor: Compositor | null = null;

async function draw(venue: VenueTheme): Promise<string> {
  const scene = await prepareScene(venue);
  const troupe = new Troupe(true);
  troupe.recast(EXTRAS, {});
  compositor ??= new Compositor(2);
  compositor.composite(
    scene,
    {
      actors: troupe.views(STATES),
      heat: HEAT[venue],
      applause: venue === "twilight_studio",
      hearts: false,
      rebuttal: null,
      spotlight: PODIUM,
      showcase: true,
    },
    PREVIEW_TIME,
    "full",
  );
  return compositor.canvas.toDataURL("image/webp", 0.92);
}

const afterPaint = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

let queue: Promise<unknown> = Promise.resolve();

/** 한 장 그릴 때마다 화면에 차례를 넘겨, 창이 먼저 열리고 그림이 하나씩 채워지게 한다. */
export function renderVenuePreview(venue: VenueTheme): Promise<string> {
  let pending = cache.get(venue);
  if (!pending) {
    pending = queue.then(afterPaint).then(() => draw(venue));
    queue = pending;
    cache.set(venue, pending);
  }
  return pending;
}
