// 장소 그림의 원본. 실제 무대와 같은 장면 엔진으로 한 장을 그리고, recordVenues.mjs가 파일로 남긴다(ADR-0023).
import type { CharacterActionState, Participant, VenueTheme } from "../src/protocol/forum";
import { PODIUM } from "../src/stage/cast/blocking";
import { Troupe } from "../src/stage/cast/troupe";
import { Compositor } from "../src/stage/render/compositor";
import { prepareScene } from "../src/stage/venues/sceneStore";

const PREVIEW_TIME = 1.6;
/** 두 배로 키워도 0.8과 구분되지 않으면서 용량이 40% 작은 값. */
const QUALITY = 0.45;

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

/** 장소 한 곳을 그려 webp 주소로 돌려준다. 같은 장소는 언제나 같은 그림이다. */
export async function drawVenue(venue: VenueTheme): Promise<string> {
  const scene = await prepareScene(venue);
  const troupe = new Troupe(true);
  troupe.recast(EXTRAS, {});
  const compositor = new Compositor(1);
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
  return compositor.canvas.toDataURL("image/webp", QUALITY);
}
