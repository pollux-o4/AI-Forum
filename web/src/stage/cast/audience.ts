// 객석 스프라이트. 뒷모습이라 얼굴 없이 윤곽과 박수 치는 손만 다르다.
import { PixelSurface, type RGB } from "../raster/surface";

export interface AudiencePose {
  lift: number;
  /** 박수 치는 손의 높이. 박수를 치지 않으면 null. */
  hand: number | null;
}

export const AUDIENCE_ORIGIN = { x: 16, y: 14 } as const;
const IDLE: AudiencePose = { lift: 0, hand: null };

export function audiencePoseAt(clapping: boolean, variant: number, t: number): AudiencePose {
  if (!clapping) return IDLE;
  return {
    lift: Math.round(Math.abs(Math.sin(t * 7 + variant * 1.4)) * -2),
    hand: -1 - Math.round(Math.sin(t * 10 + variant) * 2),
  };
}

/** 뒷모습 실루엣. 무대 쪽 위 가장자리에만 빛이 걸린다. */
export function bakeAudienceSprite(
  look: { base: RGB; rim: RGB; seat: RGB; variant: number },
  pose: AudiencePose,
): HTMLCanvasElement {
  const { base, rim, seat, variant } = look;
  const surf = new PixelSurface(32, 44);
  const cx = AUDIENCE_ORIGIN.x;
  const y = AUDIENCE_ORIGIN.y + pose.lift;
  const headR = 5 + (variant % 2) * 0.6;

  surf.fillEllipse(cx, y + 15, 10.5, 9, base);
  surf.fillRect(cx - 10, y + 15, 21, 28, base);
  surf.fillEllipse(cx, y + 2, headR, headR + 1, base);
  if (variant % 5 === 1) surf.fillEllipse(cx + 1, y - 5, 3.4, 2.8, base);
  if (variant % 5 === 2) surf.fillRect(cx - 6, y + 1, 13, 9, base);
  if (variant % 5 === 3) {
    surf.fillRect(cx - 8, y - 2, 17, 2, base);
    surf.fillRect(cx - 4, y - 6, 9, 4, base);
  }
  if (pose.hand !== null) {
    for (const hx of [cx - 9, cx + 7]) surf.fillRect(hx, y + pose.hand, 3, 8 - pose.hand, base);
  }
  // 윤곽의 윗면만 따라 빛을 건다. 한쪽 어깨는 어둡게 두어 띠처럼 보이지 않게 한다.
  for (let x = 1; x < 31; x += 1) {
    for (let py = 1; py < 30; py += 1) {
      if (!surf.getPx(x, py)[3] || surf.getPx(x, py - 1)[3]) continue;
      const strength = x < cx + 4 ? 215 : 80;
      surf.setPx(x, py, rim, strength);
      if (x < cx && py < y + 8) surf.setPx(x, py + 1, rim, strength * 0.35);
      break;
    }
  }
  const seatTop = AUDIENCE_ORIGIN.y + 15;
  surf.fillRect(cx - 12, seatTop, 25, 29, seat);
  surf.fillRect(cx - 11, seatTop - 1, 23, 1, seat);
  surf.fillRect(cx - 11, seatTop - 1, 16, 1, rim, 90);
  return surf.commit();
}
