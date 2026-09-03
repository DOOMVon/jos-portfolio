import { glyphForDepth } from "../atlas";
import type { GlyphBehaviour, GlyphSurface } from "../surface";

/**
 * Text held between two states: assembled, and dispersed into glyphs.
 *
 * One continuous parameter drives it. At 0 every character sits on the ink of
 * the real text; at 1 it has drifted outward and faded to nothing. Nothing is
 * spawned or destroyed in between, so the two directions are the same motion
 * played opposite ways rather than a dissolve animation and a separate build
 * animation that happen to bracket each other.
 *
 * The DOM text fades as the field takes over, and the field peaks in the
 * middle of the transition, so at rest neither is doing any work.
 */

/** Each character's own drift direction, so the spread is not radial. */
const SPREAD = 46;

export class DecodeBehaviour implements GlyphBehaviour {
  /** Live text nodes to sample. */
  source: (() => HTMLElement[]) | null = null;
  /** Viewport-to-surface offset. */
  origin: (() => { x: number; y: number }) | null = null;
  /** Sampler, injected so this file does not depend on layout details. */
  sampler:
    | ((els: HTMLElement[], max?: number) => { x: Float32Array; y: Float32Array; count: number })
    | null = null;

  /** 0 assembled, 1 dispersed. Set by the owner; eased here. */
  target = 0;
  private progress = 0;

  private home: { x: Float32Array; y: Float32Array; count: number } | null = null;
  private drift: Float32Array | null = null;
  private lastSwap: Float32Array | null = null;

  isActive(): boolean {
    // Idle at either end: nothing to draw when fully assembled or fully gone.
    return !(
      (this.progress < 0.002 && this.target < 0.002) ||
      (this.progress > 0.998 && this.target > 0.998)
    );
  }

  /** Current eased value, so the owner can fade the real text in step. */
  get value(): number {
    return this.progress;
  }

  invalidate(): void {
    this.home = null;
  }

  layout(): void {
    this.home = null;
  }

  private ensure(s: GlyphSurface): void {
    if (this.home || !this.source || !this.sampler) return;
    const els = this.source();
    if (els.length === 0) return;

    const sample = this.sampler(els, Math.min(s.p.capacity, 700));
    if (sample.count === 0) return;

    const o = this.origin?.() ?? { x: 0, y: 0 };
    const x = new Float32Array(sample.count);
    const y = new Float32Array(sample.count);
    for (let i = 0; i < sample.count; i++) {
      x[i] = sample.x[i] - o.x;
      y[i] = sample.y[i] - o.y;
    }

    // Two drift components per character, fixed for its lifetime so the
    // spread is stable and reversible rather than re-randomised each frame.
    const drift = new Float32Array(sample.count * 2);
    for (let i = 0; i < sample.count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.35 + Math.random() * 0.65;
      drift[i * 2] = Math.cos(a) * r;
      // Biased upward: the field lifts off the line rather than sinking.
      drift[i * 2 + 1] = (Math.sin(a) * r - 0.5) * 0.9;
    }

    this.home = { x, y, count: sample.count };
    this.drift = drift;
    this.lastSwap = new Float32Array(sample.count);

    const p = s.p;
    p.count = Math.min(p.capacity, sample.count);
    for (let i = 0; i < p.count; i++) {
      p.x[i] = x[i];
      p.y[i] = y[i];
      p.alpha[i] = 0;
      p.scale[i] = 0.3;
      p.glyph[i] = s.atlas ? glyphForDepth(s.atlas, 0.4, Math.random()) : 0;
    }
  }

  update(s: GlyphSurface, dt: number, now: number): void {
    this.ensure(s);
    const home = this.home;
    const drift = this.drift;
    const swap = this.lastSwap;
    if (!home || !drift || !swap || !s.atlas) return;

    this.progress += (this.target - this.progress) * Math.min(1, dt * 5.5);
    const q = this.progress;

    // Peaks mid-transition: the glyphs are the handover, not an overlay.
    const field = Math.sin(Math.min(1, Math.max(0, q)) * Math.PI);

    const p = s.p;
    for (let i = 0; i < p.count; i++) {
      // Characters nearer the end of the run leave slightly later, which
      // gives the dissolve a direction instead of going off all at once.
      const stagger = 1 - (i / p.count) * 0.35;
      const local = Math.min(1, Math.max(0, q * (1 + 0.35) - (1 - stagger)));

      p.x[i] = home.x[i] + drift[i * 2] * SPREAD * local;
      p.y[i] = home.y[i] + drift[i * 2 + 1] * SPREAD * local;
      p.scale[i] = 0.3 - local * 0.06;
      p.alpha[i] = field * (0.35 + 0.55 * (1 - local));

      // Churn only while in motion; a settled field would flicker for no
      // reason and read as noise.
      if (field > 0.06 && now - swap[i] > 70 + (i % 7) * 26) {
        swap[i] = now;
        p.glyph[i] = glyphForDepth(s.atlas, 0.2 + local * 0.5, Math.random());
      }
    }
  }
}
