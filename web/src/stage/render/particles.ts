// 반응 입자. 난수 대신 순번 해시를 써서 같은 입력이면 같은 그림이 나온다.
import type { Point } from "../cast/blocking";
import { hash2, type RGB } from "../raster/surface";

type Burst = "burst" | "heart" | "ring";

interface Particle extends Point {
  vx: number;
  vy: number;
  life: number;
  span: number;
  style: string;
  ring: boolean;
}

const MAX_PARTICLES = 120;

export class ParticleField {
  private items: Particle[] = [];
  private serial = 0;

  get active(): boolean {
    return this.items.length > 0;
  }

  emit(kind: Burst, at: Point, color: RGB, count = 10): void {
    const style = `rgb(${color.join()})`;
    if (kind === "ring") {
      this.items.push({ ...at, vx: 0, vy: -5, life: 0.7, span: 0.7, style, ring: true });
      return;
    }
    for (let i = 0; i < count; i += 1) {
      this.serial += 1;
      const r = (salt: number) => hash2(this.serial, salt, 77);
      const angle = (Math.PI * 2 * i) / count + r(1) * 0.4;
      const speed = 22 + r(2) * 20;
      const life = 0.8 + r(3) * 0.35;
      const rise = kind === "heart";
      this.items.push({
        x: at.x + (r(4) - 0.5) * (rise ? 160 : 11),
        y: at.y + (r(5) - 0.5) * 6,
        vx: rise ? (r(6) - 0.5) * 11 : Math.cos(angle) * speed,
        vy: rise ? -17 - r(7) * 13 : Math.sin(angle) * speed - 11,
        life,
        span: life,
        style,
        ring: false,
      });
    }
    if (this.items.length > MAX_PARTICLES) this.items.splice(0, this.items.length - MAX_PARTICLES);
  }

  clear(): void {
    this.items = [];
  }

  step(dt: number): void {
    for (const p of this.items) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.items = this.items.filter((p) => p.life > 0);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.items) {
      const left = p.life / p.span;
      ctx.globalAlpha = Math.ceil(left * 4) / 4;
      ctx.fillStyle = p.style;
      if (p.ring) {
        const r = 8 + (1 - left) * 14;
        for (let i = 0; i < 36; i += 1) {
          const angle = (i / 36) * Math.PI * 2;
          ctx.fillRect(
            Math.round(p.x + Math.cos(angle) * r),
            Math.round(p.y + Math.sin(angle) * r),
            1,
            1,
          );
        }
      } else {
        const size = left > 0.4 ? 2 : 1;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), size, size);
      }
    }
    ctx.globalAlpha = 1;
  }
}
