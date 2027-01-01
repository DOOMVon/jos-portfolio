import { getAtlas, glyphForDepth, type GlyphAtlas } from "./atlas";
import { PRINT } from "./config";
import { flake } from "../foil";
import type { Motion } from "./motions";
import { Bitmap, Sheet } from "./sheet";
import { createLoop } from "./ticker";
import { back, front, golds, ink, isDay, mono, paper } from "../theme";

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

/** A colour as one little-endian pixel without its alpha. */
function toPixel(pen: CanvasRenderingContext2D, colour: string): number {
  pen.fillStyle = colour;
  const rgb = parseInt(String(pen.fillStyle).slice(1), 16);
  return ((rgb & 0xff) << 16) | (rgb & 0xff00) | (rgb >> 16);
}

/** Draws a picture the way `object-fit: cover` shows it. Clips at the canvas or the caller. */
function cover(
  pen: CanvasRenderingContext2D,
  image: HTMLImageElement,
  w: number,
  h: number
): void {
  const ratio = image.naturalWidth / image.naturalHeight;
  const dw = Math.max(w, h * ratio);
  const dh = dw / ratio;
  pen.drawImage(image, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

/** Finer than the letters, so the shapes they form have clean edges. */
const SHAPE_DETAIL = 1.5;
/** A cell and its place in the order share 32 bits. */
const INDEX_BITS = 14;
const INDEX_MASK = (1 << INDEX_BITS) - 1;
const VALUE_MAX = 2 ** (32 - INDEX_BITS) - 1;

interface Shape {
  /** In cells. */
  x: Float32Array;
  y: Float32Array;
  light: Float32Array;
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
  private drawn = new Map<Motion["shapes"][number], Shape>();
  private motion: Motion | null = null;
  /** Where each letter is at every stop: the old picture, the shapes, the new picture. */
  private stops: Shape[] = [];

  private a: Uint16Array = new Uint16Array(0);
  private b: Uint16Array = new Uint16Array(0);
  private light = new Float32Array(0);
  private glyph = new Uint16Array(0);
  private seed = new Float32Array(0);
  /** When each cell lets go of its picture, and when it takes one back. */
  private order: Float32Array = new Float32Array(0);
  private go: Float32Array = this.order;
  private come: Float32Array = this.order;
  private key = new Uint32Array(0);
  private mask = new Bitmap();
  private stamps: Stamp[] = [];
  /** All letters of a frame, written straight into pixels: one draw instead of thousands. */
  private sheet = new Sheet();
  private frame = new ImageData(1, 1);
  private pixels = new Uint32Array(1);
  private colour = 0;
  private hot: number[] = [];
  /** The share of letters in the accent colour. All of them leave and land without it. */
  private warmth = 0;
  private dpr = 1;

  private playing: {
    start: number;
    ms: number;
    t0: number;
    t1: number;
    done: () => void;
  } | null = null;

  /** How far each cell has come apart under the pointer. */
  private heat = new Float32Array(0);
  private finger: { image: HTMLImageElement; x: number; y: number } | null = null;
  private touched: HTMLImageElement | null = null;

  /** Prints in ink, so the letters have to be where the picture is dark. */
  private inked = false;

  /** On paper the letters are ink in any light. On the page they follow it. */
  constructor(
    private canvas: HTMLCanvasElement,
    private onPaper = false
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable");
    this.ctx = ctx;
  }

  private mixInk(): void {
    this.inked = this.onPaper || isDay();
    this.colour = toPixel(this.ctx, this.onPaper ? ink() : front());
    this.hot = this.onPaper ? [] : golds().map((tone) => toPixel(this.ctx, tone));
  }

  /** The light may have changed since the pictures were read. */
  private adjust(): void {
    if (this.onPaper || this.inked === isDay()) return;
    this.mixInk();
    this.known.clear();
    this.from = this.to = null;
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
    this.mixInk();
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
    this.heat = new Float32Array(this.count);
    this.known.clear();
    this.drawn.clear();
    this.from = this.to = null;
    this.touched = this.finger = null;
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
      pen.scale(cols / this.w, rows / this.h);
      cover(pen, image, this.w, this.h);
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
      for (let i = 0; i < count; i++) {
        const lit = clamp01((tone[i] - low) / range);
        tone[i] = this.inked ? 1 - lit : lit;
      }
    }
    return tone;
  }

  /** Sorts part of a list of cells by a value from 0 to 1. */
  private sortBy(
    list: Uint16Array,
    start: number,
    end: number,
    value: (cell: number) => number
  ): void {
    const { key } = this;
    for (let i = start; i < end; i++) {
      key[i] = ((value(list[i]) * VALUE_MAX) << INDEX_BITS) | list[i];
    }
    key.subarray(start, end).sort();
    for (let i = start; i < end; i++) list[i] = key[i] & INDEX_MASK;
  }

  /** Orders part of a list left to right, and each strip of it top to bottom. */
  private sweep(list: Uint16Array, start: number, end: number, w: number, h: number) {
    const { columns } = PRINT;
    this.sortBy(list, start, end, (cell) => (cell % w) / w);
    for (let c = 0; c < columns; c++) {
      this.sortBy(
        list,
        start + Math.floor((c * (end - start)) / columns),
        start + Math.floor(((c + 1) * (end - start)) / columns),
        (cell) => Math.floor(cell / w) / h
      );
    }
  }

  /** Lists the cells by brightness, and equally bright ones by place. */
  private rank(tone: Float32Array): Uint16Array {
    const { count, seed } = this;
    const { tones } = PRINT;
    const out = new Uint16Array(count).map((_, i) => i);
    this.sortBy(out, 0, count, (cell) => tone[cell] * 0.98 + seed[cell] * 0.02);
    for (let g = 0; g < tones; g++) {
      const start = Math.floor((g * count) / tones);
      this.sweep(
        out,
        start,
        Math.floor(((g + 1) * count) / tones),
        this.cols,
        this.rows
      );
    }
    return out;
  }

  /** Turns a drawing into places for the letters. Two on one spot, and only one shows. */
  private form(shape: Motion["shapes"][number]): Shape {
    const known = this.drawn.get(shape);
    if (known) return known;
    const { count } = this;
    const w = Math.round(this.cols * SHAPE_DETAIL);
    const h = Math.round(this.rows * SHAPE_DETAIL);
    const form: Shape = {
      x: new Float32Array(count),
      y: new Float32Array(count),
      light: new Float32Array(count),
    };
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const pen = canvas.getContext("2d", { willReadFrequently: true });
    if (!pen) return form;
    shape(pen, w, h);
    const { data } = pen.getImageData(0, 0, w, h);
    const spots: number[] = [];
    for (let i = 0; i < w * h; i++) if (data[i * 4 + 3] > 90) spots.push(i);
    const list = Uint16Array.from(spots);
    if (list.length > this.key.length) this.key = new Uint32Array(list.length);
    this.sweep(list, 0, list.length, w, h);
    let last = -1;
    for (let i = 0; i < count; i++) {
      const at = Math.floor((i * list.length) / count);
      const cell = list[at] ?? 0;
      form.x[i] = ((cell % w) + 0.5) / SHAPE_DETAIL;
      form.y[i] = (Math.floor(cell / w) + 0.5) / SHAPE_DETAIL;
      form.light[i] = at === last ? 0 : data[cell * 4 + 3] / 255;
      last = at;
    }
    this.drawn.set(shape, form);
    return form;
  }

  /** Lays out every stop of a change that has shapes in it. */
  private route(motion: Motion): void {
    const { count, cols, rows, a, b, light, seed } = this;
    const place = (cells: Uint16Array, side: 0 | 1): Shape => ({
      x: Float32Array.from(cells, (cell) => (cell % cols) + 0.5),
      y: Float32Array.from(cells, (cell) => Math.floor(cell / cols) + 0.5),
      light: Float32Array.from(cells, (_, i) => 0.1 + 0.9 * light[i * 2 + side]),
    });
    const near = Uint16Array.from(a, (_, i) => i);
    if (motion.graded) near.reverse();
    else {
      const letterAt = new Uint16Array(count);
      a.forEach((cell, i) => (letterAt[cell] = i));
      const cells = Uint16Array.from(a, (_, i) => i);
      this.sweep(cells, 0, count, cols, rows);
      cells.forEach((cell, i) => (near[i] = letterAt[cell]));
    }
    const shapes = motion.shapes.map((shape) => {
      const form = this.form(shape);
      const stop: Shape = {
        x: new Float32Array(count),
        y: new Float32Array(count),
        light: new Float32Array(count),
      };
      for (let i = 0; i < count; i++) {
        stop.x[near[i]] = form.x[i];
        stop.y[near[i]] = form.y[i];
        stop.light[near[i]] = form.light[i];
      }
      return stop;
    });
    this.stops = [place(a, 0), ...shapes, place(b, 1)];
    const order = (when: Motion["go"]) =>
      new Float32Array(count).map((_, i) =>
        clamp01(
          when(((i % cols) + 0.5) / cols, (Math.floor(i / cols) + 0.5) / rows, seed[i])
        )
      );
    this.go = order(motion.go);
    this.come = order(motion.come);
  }

  /** Reads a picture ahead of time, so the first frame of a change has nothing to do. */
  prepare(image: HTMLImageElement): { tone: Float32Array; order: Uint16Array } | null {
    if (this.count === 0) return null;
    this.adjust();
    let entry = this.known.get(image);
    if (!entry) {
      const tone = this.read(image);
      entry = { tone, order: this.rank(tone) };
      this.known.set(image, entry);
    }
    return entry;
  }

  /** Chooses the two pictures. Without a first one the letters gather out of the dark. */
  pair(
    from: HTMLImageElement | null,
    to: HTMLImageElement,
    motion: Motion | null = null
  ): void {
    if (!this.atlas) return;
    this.adjust();
    if (from === this.from && to === this.to && motion === this.motion) return;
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
    this.motion = motion;
    this.go = this.come = this.order;
    this.stops = [];
    if (motion) this.route(motion);
  }

  /** Places of the brightest letters of a picture, in pixels from its corner. */
  brightest(image: HTMLImageElement, limit: number): Array<{ x: number; y: number }> {
    const order = this.prepare(image)?.order ?? [];
    const { cols, rows, w, h } = this;
    return Array.from(order.slice(-limit), (cell) => ({
      x: (((cell % cols) + 0.5) / cols) * w,
      y: ((Math.floor(cell / cols) + 0.5) / rows) * h,
    }));
  }

  clear(): void {
    this.playing = null;
    this.loop.sleep();
    this.cool();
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
  private cut(image: HTMLImageElement, gone: (cell: number) => boolean): void {
    const { ctx, mask, count, w, h } = this;
    const { alpha } = mask;
    for (let i = 0; i < count; i++) alpha[i * 4 + 3] = gone(i) ? 255 : 0;
    mask.flush();
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    cover(ctx, image, w, h);
    ctx.restore();
    ctx.globalCompositeOperation = "destination-out";
    this.spread();
    ctx.globalCompositeOperation = "source-over";
  }

  /** The mask over the whole picture, one block per cell. */
  private spread(): void {
    const { ctx, mask, w, h } = this;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(mask.canvas, 0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
  }

  private wipe(): void {
    const { ctx, w, h } = this;
    const { bleed } = PRINT;
    this.canvas.style.visibility = "visible";
    ctx.clearRect(-bleed, -bleed, w + bleed * 2, h + bleed * 2);
  }

  /** Brings the letters of this frame onto the canvas. */
  private publish(): void {
    const { bleed } = PRINT;
    this.sheet.pen?.putImageData(this.frame, 0, 0);
    this.ctx.drawImage(
      this.sheet.canvas,
      -bleed,
      -bleed,
      this.w + bleed * 2,
      this.h + bleed * 2
    );
  }

  /** `t` runs from the first picture at 0 to the second at 1, in either direction. */
  draw(t: number): void {
    const { ctx, from, to, h, motion, go, come } = this;
    if (!to) return;
    const { breaks } = PRINT;
    this.warmth = PRINT.warmth * Math.sin(Math.PI * clamp01(t));
    this.cool();
    this.wipe();
    ctx.save();
    if (motion?.quake && t < 0.5) {
      const power = motion.quake * Math.sin(Math.min(1, t / 0.5) * Math.PI);
      ctx.translate(Math.sin(t * 190) * power, Math.cos(t * 240) * power * 0.6);
    }

    const out = t / breaks;
    const back = (t - (1 - breaks)) / breaks;
    if (from && out < 1) this.cut(from, (cell) => go[cell] < out);
    if (back > 0) this.cut(to, (cell) => come[cell] > back);
    if (motion?.scan && out < 1) {
      ctx.fillStyle = this.onPaper ? ink() : front();
      ctx.fillRect(out * this.w - 1, -8, 2, h + 16);
    }

    if (this.stamps.length > 0) {
      this.pixels.fill(0);
      if (motion && from) this.travel(t, out, back, motion);
      else this.glide(t, from ? out : Infinity, back);
      this.publish();
    }
    ctx.restore();
  }

  /** Writes one letter into the frame, by its centre in canvas pixels. */
  private stamp(
    index: number,
    x: number,
    y: number,
    light: number,
    colour = this.colour
  ): void {
    const strength = (light * 256) | 0;
    if (strength < 8) return;
    const { pixels, canvas } = this;
    const { w, h, dx, dy, ink: dots } = this.stamps[index];
    const x0 = (x + dx + 0.5) | 0;
    const y0 = (y + dy + 0.5) | 0;
    if (x0 < 0 || y0 < 0 || x0 + w > canvas.width || y0 + h > canvas.height) return;
    let from = 0;
    for (let r = 0; r < h; r++) {
      let o = (y0 + r) * canvas.width + x0;
      for (let c = 0; c < w; c++, o++, from++) {
        const value = (dots[from] * strength) >> 8;
        if (value > pixels[o] >>> 24) pixels[o] = (value << 24) | colour;
      }
    }
  }

  private tint(i: number): number {
    const seed = this.seed[i];
    const tone = seed < this.warmth ? flake(seed * 9, this.warmth * 260, i) : -1;
    return this.hot[tone] ?? this.colour;
  }

  /** Straight from one picture to the other. */
  private glide(t: number, out: number, back: number): void {
    const { a, b, light, order, seed, glyph, dpr, cols, rows } = this;
    const { bleed, leaves, lands, stagger, swing } = PRINT;
    const cw = (this.w / cols) * dpr;
    const ch = (this.h / rows) * dpr;
    const edge = bleed * dpr;
    const wide = 4 * swing * this.w * dpr;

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
      const x = edge + (px + 0.5 + ((q % cols) - px) * k) * cw + arc;
      this.stamp(glyph[i], x, y + arc * (order[p] - 0.5) * 2, shine, this.tint(i));
    }
  }

  /** From one picture to the other by way of the shapes. */
  private travel(t: number, out: number, back: number, motion: Motion): void {
    const { a, b, go, come, seed, glyph, stops, dpr, cols, rows } = this;
    const { breaks, lag } = PRINT;
    const { keys } = motion;
    const cw = (this.w / cols) * dpr;
    const ch = (this.h / rows) * dpr;
    const edge = PRINT.bleed * dpr;
    const last = stops.length - 2;
    const turn = (motion.spin ?? 0) * (t - 0.5);
    const sin = Math.sin(turn);
    const cos = Math.cos(turn);

    for (let i = 0; i < this.count; i++) {
      const leaves = go[a[i]];
      const lands = come[b[i]];
      if (leaves >= out || lands <= back) continue;

      let leg = last;
      let start = 0;
      for (; leg >= 0; leg--) {
        const late = leg === last ? lands : 1 - stops[leg + 1].y[i] / rows;
        start = leg === 0 ? leaves * breaks : keys[leg * 2 - 1] + late * lag;
        if (t >= start || leg === 0) break;
      }
      const end =
        leg === last
          ? 1 - breaks + lands * breaks
          : keys[leg * 2] - (leg === 0 ? (1 - leaves) * lag : 0);
      const k = clamp01((t - start) / (end - start));
      const eased = motion.falls && leg === 0 ? k * k : smooth(k);

      const one = stops[leg];
      const two = stops[leg + 1];
      let x0 = one.x[i];
      let y0 = one.y[i];
      let x1 = two.x[i];
      let y1 = two.y[i];
      if (turn !== 0) {
        const mx = cols / 2;
        const my = rows / 2;
        // Only the shape turns, so the pictures at either end stay level.
        if (leg === 0) {
          const dx = x1 - mx;
          const dy = y1 - my;
          x1 = mx + dx * cos - dy * sin;
          y1 = my + dx * sin + dy * cos;
        } else {
          const dx = x0 - mx;
          const dy = y0 - my;
          x0 = mx + dx * cos - dy * sin;
          y0 = my + dx * sin + dy * cos;
        }
      }
      const loose = k * (1 - k) * (seed[i] - 0.5) * cols * 0.2;
      this.stamp(
        glyph[i],
        edge + (x0 + (x1 - x0) * eased + loose) * cw,
        edge + (y0 + (y1 - y0) * eased) * ch,
        one.light[i] + (two.light[i] - one.light[i]) * eased,
        this.tint(i)
      );
    }
  }

  /** Opens the picture under the pointer. It closes again behind it. */
  touch(image: HTMLImageElement, x: number, y: number): void {
    if (this.playing || this.stamps.length === 0 || !isReady(image)) return;
    if (this.touched !== image) this.heat.fill(0);
    this.touched = image;
    this.finger = { image, x, y };
    this.heal.wake();
  }

  /** The pointer has left. What is open closes by itself. */
  release(): void {
    if (!this.finger) return;
    this.finger = null;
    this.heal.wake();
  }

  private cool(): void {
    if (!this.touched) return;
    this.touched = this.finger = null;
    this.heat.fill(0);
    this.heal.sleep();
  }

  private heal = createLoop((_now, dt) => {
    const image = this.touched;
    const picture = image && this.prepare(image);
    if (!picture || !this.atlas) {
      this.heal.sleep();
      return;
    }
    const { count, cols, rows, w, h, heat, seed, finger, dpr } = this;
    const { reach, mend, push, bleed } = PRINT;
    const cw = w / cols;
    const ch = h / rows;
    const radius = Math.min(reach, w * 0.2);
    const { alpha } = this.mask;
    let changing = false;
    let open = false;
    this.wipe();
    this.pixels.fill(0);

    for (let i = 0; i < count; i++) {
      const x = ((i % cols) + 0.5) * cw;
      const y = (((i / cols) | 0) + 0.5) * ch;
      const dx = finger ? x - finger.x : 0;
      const dy = finger ? y - finger.y : 0;
      const away = finger ? Math.hypot(dx, dy) : Infinity;
      // As exact as `heat` is, or the two would never settle on the same value.
      const under = Math.fround(clamp01(1.15 - away / radius));
      const next = under > heat[i] ? under : Math.max(under, heat[i] - dt * mend);
      if (next !== heat[i]) changing = true;
      heat[i] = next;
      const apart = next > 0.08 + seed[i] * 0.4;
      alpha[i * 4 + 3] = apart ? 255 : 0;
      if (!apart) continue;
      open = true;
      const shove = under > 0 ? (under * under * push) / Math.max(8, away) : 0;
      this.stamp(
        glyphForDepth(this.atlas, 0.12 + 0.88 * picture.tone[i], seed[i]),
        (bleed + x + dx * shove) * dpr,
        (bleed + y + dy * shove) * dpr,
        0.1 + 0.9 * picture.tone[i]
      );
    }
    this.mask.flush(this.onPaper ? paper() : back());
    this.spread();
    this.publish();

    // Without a finger, what is open has yet to close, even in a frame that took no time.
    if (changing || (open && !finger)) return;
    this.heal.sleep();
    if (!open) this.clear();
  });
}
