import { getAtlas, glyphForDepth, type GlyphAtlas } from "./atlas";
import { PRINT } from "./config";
import { Bitmap, Sheet } from "./sheet";
import { createLoop } from "./ticker";
import { mono, paper } from "../theme";

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

export const isReady = (image: HTMLImageElement | null | undefined): boolean =>
  !!image && image.complete && image.naturalWidth > 0;

/** The pixels of one letter, cropped to its ink. */
interface Stamp {
  w: number;
  h: number;
  /** From the centre of the letter to the corner of the crop. */
  dx: number;
  dy: number;
  ink: Uint8Array;
}

/** Cuts every letter out of the atlas at one size, or none if the browser hides canvas pixels. */
function cutStamps(atlas: GlyphAtlas, size: number): Stamp[] {
  const { canvas, cell, cols, entries } = atlas;
  const box = Math.ceil(size);
  const strip = document.createElement("canvas");
  strip.width = box * entries;
  strip.height = box;
  const pen = strip.getContext("2d", { willReadFrequently: true });
  if (!pen) return [];
  pen.imageSmoothingQuality = "high";
  for (let g = 0; g < entries; g++) {
    const sx = (g % cols) * cell;
    const sy = ((g / cols) | 0) * cell;
    pen.drawImage(canvas, sx, sy, cell, cell, g * box, 0, box, box);
  }
  const { data } = pen.getImageData(0, 0, strip.width, box);
  const at = (g: number, x: number, y: number) =>
    data[(y * strip.width + g * box + x) * 4 + 3];
  if (at(0, 0, 0) > 40 || at(1, box - 1, 0) > 40) return [];

  return Array.from({ length: entries }, (_, g) => {
    let [left, top, right, low] = [box, box, -1, -1];
    for (let y = 0; y < box; y++) {
      for (let x = 0; x < box; x++) {
        if (at(g, x, y) < 12) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        low = Math.max(low, y);
      }
    }
    const w = Math.max(0, right - left + 1);
    const h = Math.max(0, low - top + 1);
    const ink = new Uint8Array(w * h).map((__, i) =>
      at(g, left + (i % w), top + ((i / w) | 0))
    );
    return { w, h, dx: left - box / 2, dy: top - box / 2, ink };
  });
}

/** The site's paper colour as one little-endian pixel without its alpha. */
function paperPixel(pen: CanvasRenderingContext2D): number {
  pen.fillStyle = paper();
  const rgb = parseInt(String(pen.fillStyle).slice(1), 16);
  return ((rgb & 0xff) << 16) | (rgb & 0xff00) | (rgb >> 16);
}

/**
 * Takes one picture apart into letters and puts the same letters together as the next.
 * Every letter lands where the next picture is about as bright as the spot it left.
 */
export class Print {
  private ctx: CanvasRenderingContext2D;
  private atlas: GlyphAtlas | null = null;
  private w = 0;
  private h = 0;
  private cols = 0;
  private rows = 0;
  private count = 0;

  private from: HTMLImageElement | null = null;
  private to: HTMLImageElement | null = null;
  /** What each picture looks like to the letters. */
  private known = new Map<
    HTMLImageElement,
    { tone: Float32Array; order: Uint16Array }
  >();

  private a: Uint16Array = new Uint16Array(0);
  private b: Uint16Array = new Uint16Array(0);
  private light = new Float32Array(0);
  private glyph = new Uint16Array(0);
  private seed = new Float32Array(0);
  /** When each cell lets go of its picture, and when it takes one back. */
  private order = new Float32Array(0);
  private key = new Uint32Array(0);
  private mask = new Bitmap();
  private stamps: Stamp[] = [];
  /** All letters of a frame, written straight into pixels: one draw instead of thousands. */
  private sheet = new Sheet();
  private frame = new ImageData(1, 1);
  private pixels = new Uint32Array(1);
  private colour = 0;
  private dpr = 1;

  private playing: {
    start: number;
    ms: number;
    t0: number;
    t1: number;
    done: () => void;
  } | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable");
    this.ctx = ctx;
  }

  /** Fits the letters to the picture beneath the canvas. */
  resize(width: number, height: number): void {
    if (width < 1 || height < 1) return;
    if (width === this.w && height === this.h) return;
    this.w = width;
    this.h = height;
    const dpr = Math.min(PRINT.maxDpr, window.devicePixelRatio || 1);
    this.dpr = dpr;
    this.canvas.width = Math.round((width + PRINT.bleed * 2) * dpr);
    this.canvas.height = Math.round((height + PRINT.bleed * 2) * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, PRINT.bleed * dpr, PRINT.bleed * dpr);
    this.ctx.imageSmoothingQuality = "high";
    this.atlas = getAtlas(mono(), paper(), dpr);

    this.cols = Math.max(
      PRINT.minCols,
      Math.min(PRINT.maxCols, Math.round(width / PRINT.cell))
    );
    this.rows = Math.max(1, Math.round((this.cols * height) / width));
    this.count = this.cols * this.rows;
    this.stamps = cutStamps(this.atlas, (width / this.cols) * PRINT.letter * dpr);
    this.colour = paperPixel(this.ctx);
    this.sheet.resize(this.canvas.width, this.canvas.height);
    this.frame = new ImageData(this.canvas.width, this.canvas.height);
    this.pixels = new Uint32Array(this.frame.data.buffer);
    this.light = new Float32Array(this.count * 2);
    this.glyph = new Uint16Array(this.count);
    this.seed = new Float32Array(this.count).map(() => Math.random());
    this.order = new Float32Array(this.count).map(
      (_, i) => 0.55 * (1 - ((i / this.cols) | 0) / this.rows) + 0.45 * Math.random()
    );
    this.key = new Uint32Array(this.count);
    this.mask.resize(this.cols, this.rows);
    this.known.clear();
    this.from = this.to = null;
  }

  /** Brightness of a picture under each letter, stretched to use the whole range. */
  private read(image: HTMLImageElement): Float32Array {
    const { cols, rows, count } = this;
    const tone = new Float32Array(count);
    const small = document.createElement("canvas");
    small.width = cols;
    small.height = rows;
    const pen = small.getContext("2d", { willReadFrequently: true });
    if (pen) {
      pen.imageSmoothingQuality = "high";
      pen.drawImage(image, 0, 0, cols, rows);
      const { data } = pen.getImageData(0, 0, cols, rows);
      let low = 1;
      let high = 0;
      for (let i = 0; i < count; i++) {
        tone[i] =
          (0.3 * data[i * 4] + 0.59 * data[i * 4 + 1] + 0.11 * data[i * 4 + 2]) / 255;
        low = Math.min(low, tone[i]);
        high = Math.max(high, tone[i]);
      }
      const range = Math.max(0.2, high - low);
      for (let i = 0; i < count; i++) tone[i] = clamp01((tone[i] - low) / range);
    }
    return tone;
  }

  /** Lists the cells by brightness, then left to right, then top to bottom. */
  private rank(tone: Float32Array): Uint16Array {
    const { count, cols, rows, key, seed } = this;
    const out = new Uint16Array(count);
    const sortBy = (start: number, end: number, value: (cell: number) => number) => {
      const part = key.subarray(start, end);
      for (let i = start; i < end; i++) {
        key[i] = ((value(out[i]) * 0x3ffff) << 13) | out[i];
      }
      part.sort();
      for (let i = start; i < end; i++) out[i] = key[i] & 0x1fff;
    };
    for (let i = 0; i < count; i++) out[i] = i;
    sortBy(0, count, (cell) => tone[cell] * 0.98 + seed[cell] * 0.02);
    const { tones, columns } = PRINT;
    for (let g = 0; g < tones; g++) {
      const start = Math.floor((g * count) / tones);
      const end = Math.floor(((g + 1) * count) / tones);
      sortBy(start, end, (cell) => (cell % cols) / cols);
      for (let c = 0; c < columns; c++) {
        sortBy(
          start + Math.floor((c * (end - start)) / columns),
          start + Math.floor(((c + 1) * (end - start)) / columns),
          (cell) => Math.floor(cell / cols) / rows
        );
      }
    }
    return out;
  }

  /** Reads a picture ahead of time, so the first frame of a change has nothing to do. */
  prepare(image: HTMLImageElement): { tone: Float32Array; order: Uint16Array } | null {
    if (this.count === 0) return null;
    let entry = this.known.get(image);
    if (!entry) {
      const tone = this.read(image);
      entry = { tone, order: this.rank(tone) };
      this.known.set(image, entry);
    }
    return entry;
  }

  /** Chooses the two pictures. Without a first one the letters gather out of the dark. */
  pair(from: HTMLImageElement | null, to: HTMLImageElement): void {
    if (!this.atlas || (from === this.from && to === this.to)) return;
    const after = this.prepare(to);
    const before = from ? this.prepare(from) : after;
    if (!after || !before) return;
    this.from = from;
    this.to = to;
    this.a = before.order;
    this.b = after.order;
    for (let i = 0; i < this.count; i++) {
      const lit = before.tone[this.a[i]];
      const next = after.tone[this.b[i]];
      this.light[i * 2] = lit;
      this.light[i * 2 + 1] = next;
      this.glyph[i] = glyphForDepth(
        this.atlas,
        0.12 + 0.88 * Math.max(lit, next),
        this.seed[i]
      );
    }
  }

  clear(): void {
    this.playing = null;
    this.loop.sleep();
    this.canvas.style.visibility = "hidden";
  }

  get busy(): boolean {
    return this.playing !== null;
  }

  /** Runs from one moment of the change to another on its own. */
  play(t0: number, t1: number, ms: number, done: () => void): void {
    this.playing = { start: performance.now(), ms, t0, t1, done };
    this.draw(t0);
    this.loop.wake();
  }

  private loop = createLoop((now) => {
    const run = this.playing;
    if (!run) return;
    const t = clamp01((now - run.start) / run.ms);
    this.draw(run.t0 + (run.t1 - run.t0) * t);
    if (t < 1) return;
    this.clear();
    run.done();
  });

  /** Draws a picture with the cells that are letters by now left out. */
  private cut(image: HTMLImageElement, gone: (order: number) => boolean): void {
    const { ctx, mask, count, order, w, h } = this;
    const { alpha } = mask;
    for (let i = 0; i < count; i++) alpha[i * 4 + 3] = gone(order[i]) ? 255 : 0;
    mask.flush();
    ctx.globalAlpha = 1;
    ctx.drawImage(image, 0, 0, w, h);
    ctx.globalCompositeOperation = "destination-out";
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(mask.canvas, 0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.globalCompositeOperation = "source-over";
  }

  /** `t` runs from the first picture at 0 to the second at 1, in either direction. */
  draw(t: number): void {
    const { ctx, from, to, w, h } = this;
    if (!to) return;
    const { bleed, breaks } = PRINT;
    this.canvas.style.visibility = "visible";
    ctx.clearRect(-bleed, -bleed, w + bleed * 2, h + bleed * 2);

    const out = t / breaks;
    const back = (t - (1 - breaks)) / breaks;
    if (from && out < 1) this.cut(from, (o) => o < out);
    if (back > 0) this.cut(to, (o) => o > back);

    if (this.stamps.length === 0) return;
    this.letters(t, from ? out : Infinity, back);
    this.sheet.pen?.putImageData(this.frame, 0, 0);
    ctx.drawImage(this.sheet.canvas, -bleed, -bleed, w + bleed * 2, h + bleed * 2);
  }

  private letters(t: number, out: number, back: number): void {
    const { a, b, light, order, seed, glyph, stamps, pixels, colour, dpr, cols, rows } =
      this;
    const { bleed, leaves, lands, stagger, swing } = PRINT;
    const across = this.canvas.width;
    const down = this.canvas.height;
    const cw = (this.w / cols) * dpr;
    const ch = (this.h / rows) * dpr;
    const edge = bleed * dpr;
    const wide = 4 * swing * this.w * dpr;
    pixels.fill(0);

    for (let i = 0; i < this.count; i++) {
      const p = a[i];
      const q = b[i];
      if (order[p] >= out || order[q] <= back) continue;
      const k = smooth(
        clamp01((t - leaves - seed[i] * stagger) / (lands - leaves - stagger))
      );
      let shine = 0.1 + 0.9 * (light[i * 2] + (light[i * 2 + 1] - light[i * 2]) * k);
      const px = p % cols;
      const py = (p / cols) | 0;
      const arc = k * (1 - k) * wide * (seed[i] - 0.5);
      let y = edge + (py + 0.5 + (((q / cols) | 0) - py) * k) * ch;
      if (!this.from) {
        shine *= k;
        y += (1 - k) * (0.2 + 0.5 * seed[i]) * this.h * dpr;
      }
      const strength = (shine * 256) | 0;
      if (strength < 8) continue;

      const stamp = stamps[glyph[i]];
      const { w, h, ink } = stamp;
      const x0 =
        (edge + (px + 0.5 + ((q % cols) - px) * k) * cw + arc + stamp.dx + 0.5) | 0;
      const y0 = (y + arc * (order[p] - 0.5) * 2 + stamp.dy + 0.5) | 0;
      if (x0 < 0 || y0 < 0 || x0 + w > across || y0 + h > down) continue;
      let from = 0;
      for (let r = 0; r < h; r++) {
        let o = (y0 + r) * across + x0;
        for (let c = 0; c < w; c++, o++, from++) {
          const value = (ink[from] * strength) >> 8;
          if (value > pixels[o] >>> 24) pixels[o] = (value << 24) | colour;
        }
      }
    }
  }
}
