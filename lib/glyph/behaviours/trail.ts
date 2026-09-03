import { glyphForDepth } from "../atlas";
import { easeAlphaStep } from "../integrator";
import type { GlyphBehaviour, GlyphSurface } from "../surface";

export interface TrailSource {
  x: number;
  y: number;
  dx: number;
  dy: number;
  intensity: number;
  spread: number;
}

const LIFE = 620;
const RATE = 260;

export class TrailBehaviour implements GlyphBehaviour {
  source: (() => TrailSource | null) | null = null;

  private cursor = 0;
  private emitDebt = 0;
  private alive = 0;
  private born: Float32Array | null = null;

  isActive(): boolean {
    return this.alive > 0;
  }

  burst(
    s: GlyphSurface,
    x: number,
    y: number,
    w: number,
    h: number,
    now: number,
    count = 220
  ): void {
    const p = s.p;
    if (!s.atlas) return;
    if (!this.born || this.born.length !== p.capacity) this.layout(s);
    const born = this.born!;

    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % p.capacity;

      const t = Math.random();
      const edge = Math.floor(Math.random() * 4);
      const ex = edge === 0 || edge === 2 ? x + t * w : edge === 1 ? x + w : x;
      const ey = edge === 1 || edge === 3 ? y + t * h : edge === 2 ? y + h : y;

      const ang = Math.atan2(ey - (y + h / 2), ex - (x + w / 2));
      const speed = 40 + Math.random() * 120;

      p.x[i] = ex;
      p.y[i] = ey;
      p.vx[i] = Math.cos(ang) * speed;
      p.vy[i] = Math.sin(ang) * speed;
      p.rot[i] = 0;
      p.scale[i] = 0.24 + Math.random() * 0.18;
      p.alpha[i] = 0;
      p.targetAlpha[i] = 0.4 + Math.random() * 0.5;
      p.depth[i] = 0.25 + Math.random() * 0.5;
      p.glyph[i] = glyphForDepth(s.atlas, p.depth[i], Math.random());
      born[i] = now;
    }
    this.alive += count;
  }

  layout(s: GlyphSurface): void {
    if (!this.born || this.born.length !== s.p.capacity) {
      this.born = new Float32Array(s.p.capacity);
    }
    s.p.count = s.p.capacity;
    for (let i = 0; i < s.p.count; i++) s.p.alpha[i] = 0;
  }

  update(s: GlyphSurface, dt: number, now: number): void {
    const p = s.p;
    if (!this.born) this.layout(s);
    const born = this.born!;
    const src = this.source?.();

    if (src && src.intensity > 0.01 && s.atlas) {
      this.emitDebt += RATE * src.intensity * dt;
      const emit = Math.floor(this.emitDebt);
      this.emitDebt -= emit;

      for (let n = 0; n < emit; n++) {
        const i = this.cursor;
        this.cursor = (this.cursor + 1) % p.capacity;

        const off = (Math.random() - 0.5) * src.spread;
        const px = -src.dy;
        const py = src.dx;

        const back = Math.random() * 90 * src.intensity;

        p.x[i] = src.x + px * off - src.dx * back;
        p.y[i] = src.y + py * off - src.dy * back;
        p.vx[i] = -src.dx * (30 + Math.random() * 70) * src.intensity;
        p.vy[i] = -src.dy * (30 + Math.random() * 70) * src.intensity;
        p.rot[i] = 0;
        p.scale[i] = 0.24 + Math.random() * 0.16;
        p.alpha[i] = 0;
        p.targetAlpha[i] = 0.25 + Math.random() * 0.5 * src.intensity;
        p.depth[i] = 0.2 + Math.random() * 0.5;
        p.glyph[i] = glyphForDepth(s.atlas, p.depth[i], Math.random());
        born[i] = now;
      }
    }

    // Age, drift and fade. One pass, no allocation.
    let alive = 0;
    for (let i = 0; i < p.count; i++) {
      if (p.alpha[i] <= 0.004 && p.targetAlpha[i] <= 0) continue;

      const age = (now - born[i]) / LIFE;
      if (age >= 1) {
        p.targetAlpha[i] = 0;
        p.alpha[i] = 0;
        continue;
      }

      p.x[i] += p.vx[i] * dt;
      p.y[i] += p.vy[i] * dt;
      p.vx[i] *= Math.pow(0.06, dt);
      p.vy[i] *= Math.pow(0.06, dt);
      p.targetAlpha[i] *= Math.pow(0.22, dt);
      alive++;
    }

    easeAlphaStep(p, dt, 14);
    this.alive = alive;
  }
}
