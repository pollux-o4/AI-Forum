import type { VenueTheme } from "../../protocol/forum";
import type { Venue } from "./venue";

/** 장소 하나의 그림 코드만 받는다. 무대는 굽는 동안 이전 장소를 보여 주므로 기다림이 드러나지 않는다. */
export const VENUES: Record<VenueTheme, () => Promise<Venue>> = {
  hd2d_hall: () => import("./hall").then(({ HALL }) => HALL),
  twilight_studio: () => import("./studio").then(({ STUDIO }) => STUDIO),
  cyber_neon: () => import("./neon").then(({ NEON }) => NEON),
};
