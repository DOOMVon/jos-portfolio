import { glyphForDepth } from "../atlas";
import { easeAlphaStep } from "../integrator";
import { sampleElements } from "../targets/textMask";
import type { GlyphBehaviour, GlyphSurface } from "../surface";

/**
 * The current that rises off the headline.
 *
 * Characters are emitted from the headline's own ink -- sampled with the same
 * grid sampler the hero and the information overlay use -- and drift upward,
 * fading as they climb. They are the letterforms' material leaving the
 * letterforms, not a particle field that happens to sit nearby.
 *
 * The motion is deliberately rougher than the hero's. Each character carries
 * its own drift and its own vertical speed, so the column shears rather than
 * flowing evenly, and glyphs overlap and cut across one another on the way
 * up. Controlled, but not smooth: a liquid simulation would belong to a
 * different website.
 */

const LIFE = 1500;
/** Characters per second at full intensity. */
const RATE = 150;
/** Horizontal reach of the cursor's influence, px. */
const REACH = 260;

export class UpdraftBehaviour implements GlyphBehaviour {
  /** Live headline text nodes, in surface-local coordinates. */
  source: (() => HTMLElement[]) | null = null;
  /** Offset from viewport to surface coordinates. */
  origin: (() => { x: number; y: number }) | null = null;

  private points: { x: Float32Array; y: Float32Array; count: number } | null = null;
  private debt = 0;
  private cursor = 0;
  private alive = 0;
  private born: Float32Array | null = null;
  private hot = false;
  private gain = 0;

  /** Extra emission from a click, decaying. */
  private burstGain = 0;

  enter(): void {
    this.hot = true;
  }

  leave(): void {
    this.hot = false;
  }

  /** The headline breaking apart under a click. */
  rupture(): void {
    this.burstGain = 1;
  }

  isActive(): boolean {
    return this.alive > 0 || this.hot || this.burstGain > 0.01;
  }

  layout(s: GlyphSurface): void {
    if (!this.born || this.born.length !== s.p.capacity) {
      this.born = new Float32Array(s.p.capacity);
    }
    s.p.count = s.p.capacity;
    for (let i = 0; i < s.p.count; i++) s.p.alpha[i] = 0;
    this.points = null;
  }

  /** Resample the headline's ink. Cheap enough to redo when it moves. */
  private ensurePoints(s: GlyphSurface): void {
    if (this.points || !this.source) return;
    const els = this.source();
    if (els.length === 0) return;
    const sample = sampleElements(els, 900);
    if (sample.count === 0) return;

    const o = this.origin?.() ?? { x: 0, y: 0 };
    const x = new Float32Array(sample.count);
    const y = new Float32Array(sample.count);
    for (let i = 0; i < sample.count; i++) {
      x[i] = sample.x[i] - o.x;
      y[i] = sample.y[i] - o.y;
    }
    this.points = { x, y, count: sample.count };
  }

  invalidate(): void {
    this.points = null;
  }

  update(s: GlyphSurface, dt: number, now: number): void {
    const p = s.p;
    if (!this.born) this.layout(s);
    const born = this.born!;
    this.ensurePoints(s);

    const target = this.hot ? 1 : 0;
    this.gain += (target - this.gain) * Math.min(1, dt * (this.hot ? 7 : 2.6));
    this.burstGain *= Math.pow(0.06, dt);

    const pts = this.points;
    if (pts && s.atlas && (this.gain > 0.01 || this.burstGain > 0.01)) {
      const intensity = Math.min(1, this.gain + this.burstGain * 2.2);
      this.debt += RATE * intensity * dt;
      const emit = Math.floor(this.debt);
      this.debt -= emit;

      for (let n = 0; n < emit; n++) {
        // Bias emission toward the cursor so the current answers the pointer
        // instead of pouring off the whole line at once.
        let k = (Math.random() * pts.count) | 0;
        if (s.pointerInside && this.burstGain < 0.05) {
          let best = k;
          let bestD = Infinity;
          // Three candidates is enough to bias without the cost of a sort.
          for (let a = 0; a < 3; a++) {
            const c = (Math.random() * pts.count) | 0;
            const d = Math.abs(pts.x[c] - s.px);
            if (d < bestD) {
              bestD = d;
              best = c;
            }
          }
          if (bestD > REACH && Math.random() > 0.25) continue;
          k = best;
        }

        const i = this.cursor;
        this.cursor = (this.cursor + 1) % p.capacity;

        p.x[i] = pts.x[k] + (Math.random() - 0.5) * 10;
        p.y[i] = pts.y[k] + (Math.random() - 0.5) * 6;
        // Rough, not laminar: wide spread in both speed and lateral drift so
        // the column shears and characters cut across each other.
        p.vx[i] = (Math.random() - 0.5) * 90;
        p.vy[i] = -(40 + Math.random() * 190) * (1 + this.burstGain * 1.6);
        p.rot[i] = 0;
        p.vrot[i] = (Math.random() - 0.5) * 2.4;
        p.scale[i] = 0.24 + Math.random() * 0.2;
        p.alpha[i] = 0;
        p.targetAlpha[i] = 0.3 + Math.random() * 0.55;
        p.depth[i] = 0.2 + Math.random() * 0.55;
        p.glyph[i] = glyphForDepth(s.atlas, p.depth[i], Math.random());
        born[i] = now;
      }
    }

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
      p.rot[i] += p.vrot[i] * dt;
      // Lateral drift bleeds off faster than the climb, so characters fan out
      // near the letterforms and straighten as they rise.
      p.vx[i] *= Math.pow(0.25, dt);
      p.vy[i] *= Math.pow(0.55, dt);
      p.targetAlpha[i] *= Math.pow(0.35, dt);
      alive++;
    }

    easeAlphaStep(p, dt, 13);
    this.alive = alive;
  }
}
