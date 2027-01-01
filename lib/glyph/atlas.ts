import { ATLAS_FONT_PX, ATLAS_WEIGHTS, CHARSET } from "./config";
import { front, golds, mono, onLight } from "../theme";

export interface GlyphAtlas {
  canvas: HTMLCanvasElement;
  cell: number;
  cols: number;
  entries: number;
  perWeight: number;
  dpr: number;
}

/** After the ramp, so they never show up as texture. */
const LETTERS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZ123456789'?!,abcdefghijklmnopqrstuvwxyz";

export function textGlyph(atlas: GlyphAtlas, char: string): number {
  const letter = LETTERS.indexOf(char);
  if (letter >= 0) return atlas.entries + letter;
  return atlas.perWeight + Math.max(0, CHARSET.indexOf(char));
}

function buildAtlas(
  fontStack: string,
  color: string,
  dpr: number
): GlyphAtlas {
  const perWeight = CHARSET.length;
  const entries = perWeight * ATLAS_WEIGHTS.length;
  const cell = Math.ceil(ATLAS_FONT_PX * 1.4 * dpr);
  const cols = 16;
  const rows = Math.ceil((entries + LETTERS.length) / cols);

  const canvas = document.createElement("canvas");
  canvas.width = cols * cell;
  canvas.height = rows * cell;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D context unavailable");

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;

  for (let w = 0; w < ATLAS_WEIGHTS.length; w++) {
    ctx.font = `${ATLAS_WEIGHTS[w]} ${ATLAS_FONT_PX * dpr}px ${fontStack}`;
    for (let c = 0; c < perWeight; c++) {
      const index = w * perWeight + c;
      const cx = (index % cols) * cell + cell / 2;
      const cy = Math.floor(index / cols) * cell + cell / 2;
      ctx.fillText(CHARSET[c], cx, cy);
    }
  }

  ctx.font = `500 ${ATLAS_FONT_PX * dpr}px ${fontStack}`;
  for (let i = 0; i < LETTERS.length; i++) {
    const index = entries + i;
    const cx = (index % cols) * cell + cell / 2;
    const cy = Math.floor(index / cols) * cell + cell / 2;
    ctx.fillText(LETTERS[i], cx, cy);
  }

  return { canvas, cell, cols, entries, perWeight, dpr };
}

const cache = new Map<string, GlyphAtlas>();

export function getAtlas(
  fontStack: string,
  color: string,
  dpr: number
): GlyphAtlas {
  const key = `${fontStack}|${color}|${dpr}`;
  let atlas = cache.get(key);
  if (!atlas) {
    atlas = buildAtlas(fontStack, color, dpr);
    cache.set(key, atlas);
  }
  return atlas;
}

/** Sheets in a colour that follows the light. */
const live: Array<{ atlas: GlyphAtlas; colour: () => string }> = [];

function liveAtlas(name: string, colour: () => string, dpr: number): GlyphAtlas {
  const key = `${name}|${dpr}`;
  let atlas = cache.get(key);
  if (!atlas) {
    atlas = buildAtlas(mono(), colour(), dpr);
    cache.set(key, atlas);
    live.push({ atlas, colour });
  }
  return atlas;
}

/** The letters stay where they are on their sheet and only take the other colour. */
onLight(() => {
  for (const { atlas, colour } of live) {
    const { canvas } = atlas;
    const pen = canvas.getContext("2d");
    if (!pen) continue;
    pen.globalCompositeOperation = "source-in";
    pen.fillStyle = colour();
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.globalCompositeOperation = "source-over";
  }
});

/** The letters the page is printed in. */
export const frontAtlas = (dpr: number): GlyphAtlas => liveAtlas("front", front, dpr);

/** The same letters in every tone of gold. */
export const goldAtlases = (dpr: number): GlyphAtlas[] =>
  [0, 1, 2].map((tone) => liveAtlas(`gold ${tone}`, () => golds()[tone], dpr));

export function glyphForDepth(
  atlas: GlyphAtlas,
  depth: number,
  random: number,
  spread = 0.22
): number {
  const t = Math.pow(clamp01(depth + (random - 0.5) * 2 * spread), 1.25);
  const char = Math.min(
    atlas.perWeight - 1,
    Math.floor(t * atlas.perWeight)
  );
  const weight = random < 0.35 + depth * 0.45 ? 1 : 0;
  return weight * atlas.perWeight + char;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
