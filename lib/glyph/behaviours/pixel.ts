import { smoothFalloff } from "../integrator";
import type { GlyphBehaviour, GlyphSurface } from "../surface";

/*
  The one place on the site with colour. Drawn with fillText rather than from
  the shared atlas: the atlas is single-ink by design, and tinting per cell
  would mean one atlas per palette entry.
*/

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

export class PixelBehaviour implements GlyphBehaviour {
  private image: HTMLImageElement | null = null;
  private data: ImageData | null = null;
  private sampleW = 0;
  private sampleH = 0;

  private gain = 0;
  private wanted = 0;

  private cx = 0;
  private cy = 0;

  setImage(img: HTMLImageElement): void {
    this.image = img;
    this.buildSample();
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

  layout(): void {
    this.buildSample();
  }

  /*
    Reading a small ImageData beats sampling the full-resolution bitmap every frame,
    and the cell grid is the only resolution this effect can actually show.
  */
  private buildSample(): void {
    const img = this.image;
    if (!img || !img.complete || img.naturalWidth === 0) return;

    const w = 128;
    const h = 128;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    ctx.drawImage(img, 0, 0, w, h);
    this.data = ctx.getImageData(0, 0, w, h);
    this.sampleW = w;
    this.sampleH = h;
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
    ctx.font = `600 ${CELL * 1.32}px ${
      getComputedStyle(document.documentElement)
        .getPropertyValue("--font-utility")
        .trim() || "monospace"
    }`;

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

        const sx = Math.min(this.sampleW - 1, ((x / s.w) * this.sampleW) | 0);
        const sy = Math.min(this.sampleH - 1, ((y / s.h) * this.sampleH) | 0);
        const idx = (sy * this.sampleW + sx) * 4;

        const r = data.data[idx];
        const g = data.data[idx + 1];
        const b = data.data[idx + 2];

        const [pr, pg, pb] = nearest(r, g, b);
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        const glyph = RAMP[Math.min(RAMP.length - 1, (lum * RAMP.length) | 0)];

        const a = falloff * this.gain;

        ctx.globalAlpha = a;
        ctx.fillStyle = `rgb(${pr},${pg},${pb})`;
        ctx.fillRect(gx * CELL, gy * CELL, CELL + 0.5, CELL + 0.5);

        const k = lum > 0.5 ? 0.68 : 1.42;
        ctx.globalAlpha = a * 0.55;
        ctx.fillStyle = `rgb(${clamp8(pr * k)},${clamp8(pg * k)},${clamp8(pb * k)})`;
        ctx.fillText(glyph, x, y);
      }
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }
}

function clamp8(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

/** Chroma as plain max-min. */
function chroma(r: number, g: number, b: number): number {
  return Math.max(r, g, b) - Math.min(r, g, b);
}

/*
  Straight RGB distance is wrong here because DB16 has no neutral light grey: a plain
  grey backdrop lands on the palette's tan and the whole background turns warm. Penalising chroma mismatch pushes...
*/
const CHROMA_WEIGHT = 3;

function nearest(r: number, g: number, b: number): [number, number, number] {
  const sc = chroma(r, g, b);
  let best = DB16[0];
  let bestD = Infinity;
  for (const c of DB16) {
    const dr = r - c[0];
    const dg = g - c[1];
    const db = b - c[2];
    const dc = sc - chroma(c[0], c[1], c[2]);
    const d = dr * dr + dg * dg + db * db + CHROMA_WEIGHT * dc * dc;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}
