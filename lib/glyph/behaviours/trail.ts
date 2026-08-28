import { glyphForDepth } from "../atlas";
import { easeAlphaStep } from "../integrator";
import type { GlyphBehaviour, GlyphSurface } from "../surface";

/**
 * The trail the stack leaves as it moves.
 *
 * Characters are emitted along the diagonal the tiles travel, behind the
 * direction of motion, and fade where they were dropped. They do not fall,
 * stream or rain: they are the material the tiles displace, left briefly in
 * the space the stack has just vacated.
 *
 * Intensity is driven entirely by scroll velocity, so the trail exists only
 * while the carousel is actually moving and is gone the moment it settles.
 * That is what keeps it an accent rather than an ambient effect.
 */

/** Emission origin and direction, in surface-local CSS px. */
export interface TrailSource {
  x: number;
  y: number;
  /** Unit vector the tiles are travelling along. */
  dx: number;
  dy: number;
  /** 0..1 how hard the carousel is moving right now. */
  intensity: number;
  /** Spread of the emission band, px. */
  spread: number;
}

const LIFE = 620;
/** Particles emitted per second at full intensity. */
const RATE = 260;

export class TrailBehaviour implements GlyphBehaviour {
  source: (() => TrailSource | null) | null = null;

  private cursor = 0;
  private emitDebt = 0;
  private alive = 0;
  /** Spawn timestamp per slot, for age-based fade. */
  private born: Float32Array | null = null;

  isActive(): boolean {
    return this.alive > 0;
  }

  /**
   * A one-off scatter around a tile's frame.
   *
   * Used at the moment a tile settles into, or leaves, its selected state, so
   * the change of state is carried by the same character material as
   * everything else rather than by a bare scale transition. Particles are
   * seeded straight into the buffer; the ageing pass already running takes
   * care of the fade.
   */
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

      // Along the frame, so the scatter reads as the tile's own edge coming
      // apart rather than as a cloud dropped on top of it.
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
      // Fractional debt carried between frames, so emission stays smooth at
      // any frame rate instead of quantising to one particle per tick.
      this.emitDebt += RATE * src.intensity * dt;
      const emit = Math.floor(this.emitDebt);
      this.emitDebt -= emit;

      for (let n = 0; n < emit; n++) {
        const i = this.cursor;
        this.cursor = (this.cursor + 1) % p.capacity;

        // Perpendicular offset across the travel direction.
        const off = (Math.random() - 0.5) * src.spread;
        const px = -src.dy;
        const py = src.dx;

        // Behind the motion, by a random amount, so the trail has length.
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
      // Ease out the drift so characters settle where they were dropped.
      p.vx[i] *= Math.pow(0.06, dt);
      p.vy[i] *= Math.pow(0.06, dt);
      p.targetAlpha[i] *= Math.pow(0.22, dt);
      alive++;
    }

    easeAlphaStep(p, dt, 14);
    this.alive = alive;
  }
}
