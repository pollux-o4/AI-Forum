import type { VenueTheme } from "../../protocol/forum";
import { HALL } from "./hall";
import { NEON } from "./neon";
import { STUDIO } from "./studio";
import type { Venue } from "./venue";

export const VENUES: Record<VenueTheme, Venue> = {
  hd2d_hall: HALL,
  twilight_studio: STUDIO,
  cyber_neon: NEON,
};
