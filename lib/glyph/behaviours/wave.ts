import { glyphForDepth } from "../atlas";
import { easeAlphaStep, smoothFalloff } from "../integrator";
import type { GlyphBehaviour, GlyphSurface } from "../surface";

/**
 * A wave of typographic matter passing through a block.
 *
 * Not rain and not a particle cloud: the characters sit on a fixed grid and
 * never travel. What moves is a band of density sweeping across them, so the
 * block reads as one continuous material being disturbed rather than as
 * objects flying around inside a box. Each cell drifts slightly and swaps
 * glyph on its own schedule, which is the same controlled randomness the
 * landing page field uses.
 *
 * The cursor adds a local swell on top of the travelling band, so the wave
 * acknowledges the pointer without becoming a trail that follows it.
 */

const CELL = 10;
/** Seconds for the band to cross the block once. */
const PERIOD = 2.6;
/** Band width as a fraction of the block. */
const BAND = 0.5;
/** How far the front bows across the block's height, in px. */
const CREST = 30;
/** Vertical wavelength of the front, in px. */
const CREST_WAVE = 150;
/**
 * The wave's body.
 *
 * The block turns over where the wave crosses it: its light surface floods
 * to the page's dark ink, the label flips to light, and the characters
 * riding the wave are light-on-dark -- the exact material of the landing
 * page. That is what makes this the same website rather than a second effect.
 *
 * Drawn as nested paths rather than a gradient or a per-cell tint. Nested
 * paths give the front a soft shoulder while staying one continuous shape;
 * per-cell tinting reads as a mosaic and would collide with the photo, which
 * is the one place on the site allowed to look like pixels.
 */
const BODY_LAYERS = 24;
const BODY_ALPHA = 0.115;
const CURSOR_RADIUS = 90;
/** Vertical reach of the cursor's pull on the front, in px. */
const PULL_SIGMA = 78;
/** How far the front is dragged toward the pointer, 0..1. */
const PULL = 0.5;
const SWAP_MS = 90;

/** What the block needs to redraw its own label in the inverted ink. */
export interface LabelPaint {
  text: string;
  font: string;
  /** Left edge and baseline of the text, in surface-local CSS px. */
  x: number;
  baseline: number;
  letterSpacing: string;
  /** Ink to use where the wave has darkened the block. */
  color: string;
}

export class WaveBehaviour implements GlyphBehaviour {
  /**
   * Supplied by the block. The label stays dark DOM text; where the dark wave
   * covers it, the same word is repainted in light ink on the canvas, clipped
   * to exactly the disturbed region. The result is a legible label that
   * inverts locally as the wave crosses it, rather than a second text layer
   * floating above the effect.
   */
  labelSource: (() => LabelPaint[] | null) | null = null;

  /** 0..1 master gain, eased so entering and leaving are never abrupt. */
  private gain = 0;
  private wanted = 0;
  private phase = 0;
  private cols = 0;
  private rows = 0;

  /** Centre of the band in surface x, exposed so the label can invert. */
  bandX = 0;
  private crestPhase = 0;
  private ptrX = 0;
  private ptrY = 0;
  private ptrIn = false;
  bandHalfWidth = 0;
  intensity = 0;

  enter(): void {
    this.wanted = 1;
  }

  leave(): void {
    this.wanted = 0;
  }

  /** True once the wave has fully faded, so the surface can sleep. */
  isActive(): boolean {
    return this.gain > 0.004 || this.wanted > 0;
  }

  layout(s: GlyphSurface): void {
    this.cols = Math.max(1, Math.floor(s.w / CELL));
    this.rows = Math.max(1, Math.floor(s.h / CELL));

    const count = Math.min(s.p.capacity, this.cols * this.rows);
    const p = s.p;
    p.count = count;

    const offsetX = (s.w - this.cols * CELL) / 2;
    const offsetY = (s.h - this.rows * CELL) / 2;

    for (let i = 0; i < count; i++) {
      const col = i % this.cols;
      const row = (i / this.cols) | 0;
      p.hx[i] = offsetX + col * CELL + CELL / 2;
      p.hy[i] = offsetY + row * CELL + CELL / 2;
      p.x[i] = p.hx[i];
      p.y[i] = p.hy[i];
      p.u[i] = this.cols > 1 ? col / (this.cols - 1) : 0;
      p.alpha[i] = 0;
      p.scale[i] = 0.3;
    }
  }

  update(s: GlyphSurface, dt: number, now: number): void {
    const p = s.p;

    // Master gain. Slower out than in: the wave should recede, not vanish.
    const rate = this.wanted > this.gain ? 6 : 3.2;
    this.gain += (this.wanted - this.gain) * Math.min(1, dt * rate);

    this.phase = (this.phase + dt / PERIOD) % 1;
    this.crestPhase += dt * 1.15;

    this.ptrIn = s.pointerInside;
    this.ptrX = s.px;
    this.ptrY = s.py;

    // Band centre travels left to right, echoing the loading wavefront.
    this.bandX = this.phase * (s.w + s.w * BAND * 2) - s.w * BAND;
    this.bandHalfWidth = s.w * BAND * 0.5;
    this.intensity = this.gain;

    const half = this.bandHalfWidth;

    for (let i = 0; i < p.count; i++) {
      // The front bows as it travels, so the wave arrives as a curve rather
      // than a rectangular scan bar sweeping across the block.
      const dx = p.hx[i] - this.centreAt(p.hy[i]);
      // Cosine profile across the band: no hard edges, so the wave has a
      // leading and trailing slope rather than a boundary.
      const inBand = Math.abs(dx) < half ? 0.5 + 0.5 * Math.cos((dx / half) * Math.PI) : 0;

      // Standing grain so the band is not a flat sheet of ink.
      const grain =
        0.55 +
        0.45 *
          Math.sin(p.hx[i] * 0.055 + p.hy[i] * 0.031 + now * 0.0011 + p.seed[i] * 6.3);

      // Raised off the floor so the band reads as material with a soft edge
      // rather than fading to nothing before it reaches full density.
      let v = Math.pow(inBand, 0.78) * grain;

      // Cursor swell.
      if (s.pointerInside) {
        const cdx = p.hx[i] - s.px;
        const cdy = p.hy[i] - s.py;
        const w = smoothFalloff(Math.hypot(cdx, cdy), CURSOR_RADIUS);
        v = Math.min(1, v + w * 0.75 * grain);
      }

      p.depth[i] = v;
      p.targetAlpha[i] = v * this.gain;
      p.scale[i] = 0.3 + v * 0.26;

      // Gentle inertial drift, never per-frame random.
      const drift = v * 2.2;
      p.x[i] = p.hx[i] + Math.sin(now * 0.0016 + p.seed[i] * 25) * drift;
      p.y[i] = p.hy[i] + Math.cos(now * 0.0013 + p.seed[i] * 17) * drift;

      if (v > 0.12 && now - p.lastSwap[i] > SWAP_MS + p.seed[i] * 260) {
        p.lastSwap[i] = now;
        p.glyph[i] = s.atlas ? glyphForDepth(s.atlas, v, Math.random()) : 0;
      }
    }

    easeAlphaStep(p, dt, 12);
  }

  /**
   * Horizontal centre of the front at a given row.
   *
   * The pointer does not add a shape of its own; it drags the front toward
   * itself over a limited vertical reach. The wave bulges where the cursor
   * is and relaxes back above and below, which reads as the material being
   * disturbed rather than as a circle following the mouse around.
   */
  centreAt(y: number): number {
    let c = this.bandX + Math.sin(y / CREST_WAVE + this.crestPhase) * CREST;
    if (this.ptrIn) {
      const dy = y - this.ptrY;
      const w = Math.exp(-(dy * dy) / (2 * PULL_SIGMA * PULL_SIGMA));
      c += (this.ptrX - c) * w * PULL * this.gain;
    }
    return c;
  }

  /** Trace the bowed front at a given half-width. */
  private frontPath(s: GlyphSurface, half: number): void {
    const ctx = s.ctx;
    const step = 12;
    ctx.beginPath();
    ctx.moveTo(this.centreAt(0) - half, 0);
    for (let y = step; y <= s.h; y += step) {
      ctx.lineTo(this.centreAt(y) - half, y);
    }
    ctx.lineTo(this.centreAt(s.h) - half, s.h);
    ctx.lineTo(this.centreAt(s.h) + half, s.h);
    for (let y = s.h - step; y >= 0; y -= step) {
      ctx.lineTo(this.centreAt(y) + half, y);
    }
    ctx.lineTo(this.centreAt(0) + half, 0);
    ctx.closePath();
  }

  /**
   * Flood the block's surface where the wave is. Nested paths from widest to
   * narrowest accumulate into a soft shoulder at the front and a solid core.
   *
   */
  prePaint(s: GlyphSurface): void {
    if (this.gain < 0.01) return;
    const ctx = s.ctx;
    ctx.fillStyle = this.bodyColor;
    ctx.globalAlpha = BODY_ALPHA * this.gain;

    for (let k = BODY_LAYERS; k >= 1; k--) {
      this.frontPath(s, this.bandHalfWidth * (k / BODY_LAYERS));
      ctx.fill();
    }

    ctx.globalAlpha = 1;
  }

  /** Ink the block floods to. Set by the block to the page background. */
  bodyColor = "#181818";

  paint(s: GlyphSurface): void {
    if (this.gain < 0.01) return;
    const lines = this.labelSource?.();
    if (!lines || lines.length === 0) return;

    const ctx = s.ctx;
    const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };

    /*
      Two separate clipped passes rather than one combined path.

      Adding the cursor arc as a second subpath of the band polygon cancels
      under the nonzero fill rule wherever their windings oppose, which
      punches a hole in the clip exactly where the pointer is -- the one
      place the label most needs to stay legible. Drawing twice costs a
      second fillText and cannot produce that class of bug.
    */
    const stroke = (clip: () => void) => {
      ctx.save();
      clip();
      ctx.clip();
      ctx.globalAlpha = this.gain;
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      for (const line of lines) {
        ctx.fillStyle = line.color;
        ctx.font = line.font;
        if ("letterSpacing" in c) c.letterSpacing = line.letterSpacing;
        ctx.fillText(line.text, line.x, line.baseline);
      }
      if ("letterSpacing" in c) c.letterSpacing = "0px";
      ctx.restore();
    };

    // Inverted exactly where the block has turned over. The front already
    // bulges toward the pointer, so one clip covers both.
    stroke(() => this.frontPath(s, this.bandHalfWidth * 0.86));

    ctx.globalAlpha = 1;
  }
}
