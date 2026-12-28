import { smoothFalloff } from "../integrator";
import type { GlyphBehaviour, GlyphSurface } from "../surface";
import { mono } from "../../theme";

const DB16: Array<[number, number, number]> = [
  [20, 12, 28],
  [68, 36, 52],
  [48, 52, 109],
  [78, 74, 78],
  [133, 76, 48],
  [52, 101, 36],
  [208, 70, 72],
  [117, 113, 97],
  [89, 125, 206],
  [210, 125, 44],
  [133, 149, 161],
  [109, 170, 44],
  [210, 170, 153],
  [109, 194, 202],
  [218, 212, 94],
  [222, 238, 214],
];

const RAMP = ".:;+*oO#@";

const CELL = 12;
const RADIUS = 124;
const SAMPLE = 128;

const css = (c: [number, number, number], k: number) =>
  `rgb(${c.map((v) => Math.min(255, (v * k) | 0)).join(",")})`;
const FILLS = DB16.map((c) => css(c, 1));
const MARKS = DB16.flatMap((c) => [css(c, 1.42), css(c, 0.68)]);

export class PixelBehaviour implements GlyphBehaviour {
  private data: Uint8ClampedArray | null = null;
  private readonly inks = new Uint8Array(SAMPLE * SAMPLE);
  private readonly ramps = new Uint8Array(SAMPLE * SAMPLE);

  private gain = 0;
  private wanted = 0;

  private cx = 0;
  private cy = 0;

  setImage(img: HTMLImageElement): void {
    if (!img.complete || img.naturalWidth === 0) return;
    const canvas = document.createElement("canvas");
    canvas.width = SAMPLE;
    canvas.height = SAMPLE;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, SAMPLE, SAMPLE);
    this.data = ctx.getImageData(0, 0, SAMPLE, SAMPLE).data;
    this.inks.fill(0);
  }

  enter(): void {
    this.wanted = 1;
  }

  leave(): void {
    this.wanted = 0;
  }

  isActive(): boolean {
    return this.gain > 0.004 || this.wanted > 0;
  }

  private classify(at: number, data: Uint8ClampedArray): void {
    const r = data[at * 4];
    const g = data[at * 4 + 1];
    const b = data[at * 4 + 2];
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    this.ramps[at] = Math.min(RAMP.length - 1, (lum * RAMP.length) | 0);
    this.inks[at] = 1 + nearest(r, g, b) * 2 + (lum > 0.5 ? 1 : 0);
  }

  update(s: GlyphSurface, dt: number): void {
    const rate = this.wanted > this.gain ? 7 : 3.4;
    this.gain += (this.wanted - this.gain) * Math.min(1, dt * rate);

    if (s.pointerInside) {
      this.cx = s.px;
      this.cy = s.py;
    }
    s.p.count = 0;
  }

  paint(s: GlyphSurface): void {
    const data = this.data;
    if (!data || this.gain < 0.01) return;

    const ctx = s.ctx;
    const radius = RADIUS * (0.35 + this.gain * 0.65);

    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${CELL * 1.32}px ${mono()}`;

    const minX = Math.max(0, Math.floor((this.cx - radius) / CELL));
    const maxX = Math.min(Math.ceil(s.w / CELL), Math.ceil((this.cx + radius) / CELL));
    const minY = Math.max(0, Math.floor((this.cy - radius) / CELL));
    const maxY = Math.min(Math.ceil(s.h / CELL), Math.ceil((this.cy + radius) / CELL));

    for (let gy = minY; gy < maxY; gy++) {
      for (let gx = minX; gx < maxX; gx++) {
        const x = gx * CELL + CELL / 2;
        const y = gy * CELL + CELL / 2;

        const falloff = smoothFalloff(Math.hypot(x - this.cx, y - this.cy), radius);
        if (falloff <= 0.02) continue;

        const sx = Math.min(SAMPLE - 1, ((x / s.w) * SAMPLE) | 0);
        const sy = Math.min(SAMPLE - 1, ((y / s.h) * SAMPLE) | 0);
        const at = sy * SAMPLE + sx;
        if (this.inks[at] === 0) this.classify(at, data);
        const tone = this.inks[at] - 1;

        const a = falloff * this.gain;

        ctx.globalAlpha = a;
        ctx.fillStyle = FILLS[tone >> 1];
        ctx.fillRect(gx * CELL, gy * CELL, CELL + 0.5, CELL + 0.5);

        ctx.globalAlpha = a * 0.55;
        ctx.fillStyle = MARKS[tone];
        ctx.fillText(RAMP[this.ramps[at]], x, y);
      }
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }
}

function chroma(r: number, g: number, b: number): number {
  return Math.max(r, g, b) - Math.min(r, g, b);
}

// The palette has no light grey, so plain RGB distance turns grey backgrounds tan.
const CHROMA_WEIGHT = 3;

function nearest(r: number, g: number, b: number): number {
  const sc = chroma(r, g, b);
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < DB16.length; i++) {
    const c = DB16[i];
    const dr = r - c[0];
    const dg = g - c[1];
    const db = b - c[2];
    const dc = sc - chroma(c[0], c[1], c[2]);
    const d = dr * dr + dg * dg + db * db + CHROMA_WEIGHT * dc * dc;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}
