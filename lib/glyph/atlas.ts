import { ATLAS_FONT_PX, ATLAS_WEIGHTS, CHARSET } from "./config";

/**
 * A pre-rendered grid of every glyph at every weight.
 *
 * Blitting a sub-rect of one bitmap with drawImage is roughly 4x faster than
 * calling fillText per particle, and it removes text shaping from the frame
 * entirely. Uniform cells are possible because the utility face is monospaced.
 */
export interface GlyphAtlas {
  canvas: HTMLCanvasElement;
  /** Cell size in device pixels. */
  cell: number;
  cols: number;
  /** Total number of cells: CHARSET.length * ATLAS_WEIGHTS.length. */
  entries: number;
  /** Cells belonging to one weight, i.e. CHARSET.length. */
  perWeight: number;
  dpr: number;
}

export function buildAtlas(
  fontStack: string,
  color: string,
  dpr: number
): GlyphAtlas {
  const perWeight = CHARSET.length;
  const entries = perWeight * ATLAS_WEIGHTS.length;
  const cell = Math.ceil(ATLAS_FONT_PX * 1.4 * dpr);
  const cols = 16;
  const rows = Math.ceil(entries / cols);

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

  return { canvas, cell, cols, entries, perWeight, dpr };
}

/**
 * Pick a glyph whose visual density matches `depth`.
 * CHARSET is ordered light to heavy, so depth maps almost directly onto it.
 * `spread` widens the window so a region never reads as a single repeated
 * character.
 */
/**
 * Cached atlases, keyed by font stack, colour and DPR.
 *
 * The landing page needs light glyphs on the dark page; the Malvin blocks
 * need dark glyphs on their light fill. Both are the same grid rendered in a
 * different ink, so they are built once each and shared by every surface
 * rather than rebuilt per component.
 */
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

export function glyphForDepth(
  atlas: GlyphAtlas,
  depth: number,
  random: number,
  spread = 0.22
): number {
  // Curved rather than linear: a linear map sends too much of the field into
  // the heavy end of the charset and the composition reads as alphabet soup
  // instead of typographic texture.
  const t = Math.pow(clamp01(depth + (random - 0.5) * 2 * spread), 1.25);
  const char = Math.min(
    atlas.perWeight - 1,
    Math.floor(t * atlas.perWeight)
  );
  // Heavier glyphs get the bolder weight more often. This is what makes a
  // `G` read as denser material than an `i` without switching the whole
  // composition's font.
  const weight = random < 0.35 + depth * 0.45 ? 1 : 0;
  return weight * atlas.perWeight + char;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
