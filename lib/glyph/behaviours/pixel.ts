import { smoothFalloff } from "../integrator";
import type { GlyphBehaviour, GlyphSurface } from "../surface";

/**
 * The portrait, reconstructed around the cursor as character pixels.
 *
 * The photograph sits underneath in greyscale. This paints over a disc around
 * the pointer, reading the original pixels, quantising them through a
 * DB16-derived palette and drawing each cell as a character whose visual
 * density tracks that cell's luminance. Dense glyphs carry bright cells,
 * sparse ones carry dark cells, so the tonal structure survives the
 * quantisation and the face stays recognisable.
 *
 * This is the one place on the site where colour exists. It is drawn with
 * fillText rather than from the shared atlas because the atlas is single-ink
 * by design, and tinting per cell would mean one atlas per palette entry.
 *
 * The user should read pixel art first and characters second. That ordering
 * is why each cell is filled with its quantised colour and the glyph is then
 * drawn *inside* that block in a shifted shade of the same colour: the
 * character becomes grain within a pixel rather than a letter sitting on top
 * of the photo. Drawing glyphs alone reads as ASCII art, which the brief
 * explicitly rules out.
 */

/** DB16 (DawnBringer 16), the reference palette for the treatment. */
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

/** Light to heavy. Index maps to the cell's luminance. */
const RAMP = ".:;+*oO#@";

/* One step up from 9px: the cells now read as pixels at normal viewing
   distance without tipping into a coarse filter. */
const CELL = 12;
const RADIUS = 124;

export class PixelBehaviour implements GlyphBehaviour {
  private image: HTMLImageElement | null = null;
  private data: ImageData | null = null;
  private sampleW = 0;
  private sampleH = 0;

  /** 0..1 presence of the effect, eased so it dissolves rather than cuts. */
  private gain = 0;
  private wanted = 0;

  /** Latched pointer, so the region eases out from where it left. */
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

  /**
   * Rasterise the photo once at roughly one pixel per cell. Reading a small
   * ImageData beats sampling the full-resolution bitmap every frame, and the
   * cell grid is the only resolution this effect can actually show.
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
    // This behaviour paints directly; no particles are used.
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

        // Map surface position to the sampled bitmap.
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

        // The pixel itself.
        ctx.globalAlpha = a;
        ctx.fillStyle = `rgb(${pr},${pg},${pb})`;
        ctx.fillRect(gx * CELL, gy * CELL, CELL + 0.5, CELL + 0.5);

        // Grain inside the pixel: the same colour pushed away from mid grey,
        // so the character is felt as texture rather than read as a letter.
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

/**
 * Nearest DB16 entry by squared distance in RGB.
 *
 * Deliberately not perceptual: DB16 is a small hand-picked palette, and
 * plain RGB distance keeps the original colour relationships -- the blue
 * jacket stays blue against a neutral ground -- which matters more here than
 * strict perceptual accuracy.
 */
function clamp8(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

/** Chroma as plain max-min. Enough to tell neutral from saturated. */
function chroma(r: number, g: number, b: number): number {
  return Math.max(r, g, b) - Math.min(r, g, b);
}

/**
 * Weight on the saturation mismatch term.
 *
 * Straight RGB distance is wrong here because DB16 has no neutral light
 * grey: a plain grey backdrop lands on the palette's tan and the whole
 * background turns warm. Penalising chroma mismatch pushes desaturated
 * source pixels onto desaturated palette entries and keeps saturated ones
 * saturated, which is what carries the photograph's colour relationships
 * through the quantisation.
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
