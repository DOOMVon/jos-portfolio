import { glyphForDepth } from "../atlas";
import { easeAlphaStep, springStep } from "../integrator";
import { sampleElements } from "../targets/textMask";
import type { GlyphBehaviour, GlyphSurface } from "../surface";

/**
 * The information textbox, assembled from characters and taken apart again.
 *
 * This is the landing page's reveal used a second time, which is the point:
 * the overlay is not a modal that fades, it is the same material rearranging.
 * Particles are sampled from the real overlay text with the same grid
 * sampler, spring in from the block that was clicked, and dissolve as the DOM
 * text takes over. Closing runs the same path backwards, collapsing the
 * characters into the block's footprint.
 */

export type AssembleState = "idle" | "opening" | "open" | "closing";

const OPEN_MS = 620;
const CLOSE_MS = 520;
/** Spring stiffness, critically damped at c = 2*sqrt(k). */
const K = 150;
const C = 24.5;

export class AssembleBehaviour implements GlyphBehaviour {
  state: AssembleState = "idle";

  /** Rect of the originating block, in surface-local CSS px. */
  private from = { x: 0, y: 0, w: 0, h: 0 };
  private started = 0;
  private targets: { x: Float32Array; y: Float32Array; count: number } | null =
    null;

  /** 0..1, how far the DOM text should be faded up. */
  textReveal = 0;

  isActive(): boolean {
    return this.state !== "idle";
  }

  update(s: GlyphSurface, dt: number, now: number): void {
    const p = s.p;
    const elapsed = now - this.started;

    if (this.state === "opening") {
      const t = Math.min(1, elapsed / OPEN_MS);
      springStep(p, dt, K, C);
      this.churn(s, now, 1 - t);

      // Text comes up once the characters have mostly landed, so the reader
      // never sees a half-assembled sentence competing with real type.
      this.textReveal = t < 0.45 ? 0 : (t - 0.45) / 0.55;
      const fade = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
      for (let i = 0; i < p.count; i++) p.targetAlpha[i] = Math.max(0, fade);
      easeAlphaStep(p, dt, 10);

      if (t >= 1) {
        this.state = "open";
        this.textReveal = 1;
        p.count = 0;
      }
      return;
    }

    if (this.state === "closing") {
      const t = Math.min(1, elapsed / CLOSE_MS);
      // Text decomposes first, then the characters collapse into the block.
      this.textReveal = Math.max(0, 1 - t / 0.3);

      if (t > 0.28) {
        const k = (t - 0.28) / 0.72;
        for (let i = 0; i < p.count; i++) {
          // Converge on the block footprint.
          p.tx[i] = this.from.x + p.seed[i] * this.from.w;
          p.ty[i] = this.from.y + ((p.seed[i] * 97.13) % 1) * this.from.h;
          p.targetAlpha[i] = Math.max(0, 1 - k);
        }
      }
      springStep(p, dt, K * 0.7, C * 0.84);
      this.churn(s, now, Math.min(1, t * 1.6));
      easeAlphaStep(p, dt, 9);

      if (t >= 1) {
        this.state = "idle";
        this.textReveal = 0;
        p.count = 0;
      }
      return;
    }
  }

  /**
   * Glyph churn, strongest while the characters are unresolved. `amount` is
   * 0..1; at 0 the glyphs settle and stop flickering.
   */
  private churn(s: GlyphSurface, now: number, amount: number): void {
    if (amount <= 0.02 || !s.atlas) return;
    const p = s.p;
    const interval = 40 + (1 - amount) * 400;
    for (let i = 0; i < p.count; i++) {
      if (now - p.lastSwap[i] > interval + p.seed[i] * 200) {
        p.lastSwap[i] = now;
        p.glyph[i] = glyphForDepth(s.atlas, 0.3 + amount * 0.5, Math.random());
      }
    }
  }

  /**
   * Begin assembling. `els` are the overlay's live text nodes; `fromRect` is
   * the block the user clicked, both already in surface-local coordinates.
   */
  open(
    s: GlyphSurface,
    els: HTMLElement[],
    fromRect: { x: number; y: number; w: number; h: number },
    now: number
  ): void {
    const sample = sampleElements(els, s.p.capacity);
    if (sample.count === 0) {
      // Nothing measurable to assemble from; show the text directly rather
      // than leaving the overlay blank.
      this.state = "open";
      this.textReveal = 1;
      return;
    }

    this.targets = sample;
    this.from = fromRect;
    this.started = now;
    this.state = "opening";

    const p = s.p;
    p.count = Math.min(p.capacity, sample.count);

    for (let i = 0; i < p.count; i++) {
      p.tx[i] = sample.x[i];
      p.ty[i] = sample.y[i];
      p.hx[i] = sample.x[i];
      p.hy[i] = sample.y[i];
      // Start scattered across the block that was clicked.
      p.x[i] = fromRect.x + p.seed[i] * fromRect.w;
      p.y[i] = fromRect.y + ((p.seed[i] * 97.13) % 1) * fromRect.h;
      p.vx[i] = 0;
      p.vy[i] = 0;
      p.rot[i] = 0;
      p.alpha[i] = 0;
      p.targetAlpha[i] = 1;
      p.scale[i] = 0.3;
      p.glyph[i] = s.atlas ? glyphForDepth(s.atlas, 0.5, Math.random()) : 0;
    }
  }

  close(s: GlyphSurface, now: number): void {
    if (this.state === "idle" || this.state === "closing") return;

    const sample = this.targets;
    this.started = now;
    this.state = "closing";
    this.textReveal = 1;

    if (!sample) {
      this.state = "idle";
      this.textReveal = 0;
      return;
    }

    // Repopulate from the text's own positions so the characters appear to
    // fall out of the words rather than arriving from somewhere else.
    const p = s.p;
    p.count = Math.min(p.capacity, sample.count);
    for (let i = 0; i < p.count; i++) {
      p.x[i] = sample.x[i];
      p.y[i] = sample.y[i];
      p.tx[i] = sample.x[i];
      p.ty[i] = sample.y[i];
      p.vx[i] = 0;
      p.vy[i] = 0;
      p.alpha[i] = 0;
      p.targetAlpha[i] = 1;
      p.scale[i] = 0.3;
    }
  }
}
