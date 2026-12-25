// 무대 엔진으로 미리 그린 장소 그림. 다시 그리기: pnpm record:venues (ADR-0023)
import type { VenueTheme } from "../protocol/forum";
import neon from "./venues/cyber_neon.webp";
import hall from "./venues/hd2d_hall.webp";
import studio from "./venues/twilight_studio.webp";

export const VENUE_ART: Record<VenueTheme, string> = {
  hd2d_hall: hall,
  twilight_studio: studio,
  cyber_neon: neon,
};
