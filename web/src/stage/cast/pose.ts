// 연사의 자세. 스프라이트에 보이는 차이를 만드는 값만 담는다.
import type { VenueTheme } from "../../protocol/forum";

export type CharacterVariantId = "keynote" | "moderator" | "founder" | "cto" | "guest";

/** 스프라이트에 보이는 차이를 만드는 값 전부. 이 값이 곧 캐시 키다. */
export interface ActorPose {
  variant: CharacterVariantId;
  venue: VenueTheme;
  seated: boolean;
  /** 걷는 중이면 0..3, 서 있으면 null. */
  stride: number | null;
  speaking: boolean;
  rebutting: boolean;
  mouthOpen: boolean;
  blink: boolean;
  gesture: 0 | 1;
}
