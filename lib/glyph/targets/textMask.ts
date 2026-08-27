/**
 * Text mask sampling.
 *
 * This is the primitive the whole system is built on. Render text to an
 * offscreen canvas, then walk it as a grid of character cells and emit one
 * particle per cell that contains ink.
 *
 * Grid sampling rather than random point picking is what makes the result
 * read as typography built out of characters. Picking N random points from
 * the ink packs glyphs on top of each other and the word turns into a solid
 * shape; one particle per cell guarantees the spacing a character needs.
 *
 * The same function produces JO'S PORTFOLIO, the navigation and hero reveal,
 * and the hero's decomposed state, which is why the intro reads as one
 * continuous event rather than four effects handing off.
 */

export interface MaskSample {
  x: Float32Array;
  y: Float32Array;
  count: number;
}

const ALPHA_THRESHOLD = 84;
/** Cell aspect. Mono glyphs are roughly 0.6 wide by 1.0 tall. */
const CELL_ASPECT = 1.32;
/** Grid jitter, px. Enough to break the lattice, not enough to collide. */
const JITTER = 0.9;

let scratch: HTMLCanvasElement | null = null;

function getScratch(w: number, h: number): CanvasRenderingContext2D {
  if (!scratch) scratch = document.createElement("canvas");
  const cw = Math.max(1, Math.ceil(w));
  const ch = Math.max(1, Math.ceil(h));
  if (scratch.width < cw) scratch.width = cw;
  if (scratch.height < ch) scratch.height = ch;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("2D context unavailable");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, scratch.width, scratch.height);
  ctx.fillStyle = "#fff";
  return ctx;
}

/**
 * Walk `w` x `h` of the scratch canvas as character cells and push the
 * origin-offset centre of every inked cell into `outX` / `outY`.
 */
function harvestGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cell: number,
  originX: number,
  originY: number,
  outX: number[],
  outY: number[]
): void {
  const cw = Math.ceil(w);
  const ch = Math.ceil(h);
  if (cw < 1 || ch < 1) return;

  const data = ctx.getImageData(0, 0, cw, ch).data;
  const stepX = cell;
  const stepY = cell * CELL_ASPECT;
  const cols = Math.ceil(cw / stepX);
  const rows = Math.ceil(ch / stepY);

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x0 = col * stepX;
      const y0 = row * stepY;

      // Five probes per cell: centre plus quarters. Cheaper than scanning
      // every pixel and, at these cell sizes, indistinguishable.
      let inked = false;
      for (let s = 0; s < 5 && !inked; s++) {
        const fx = s === 0 ? 0.5 : s < 3 ? 0.25 : 0.75;
        const fy = s === 0 ? 0.5 : s % 2 === 1 ? 0.3 : 0.7;
        const px = Math.min(cw - 1, Math.floor(x0 + stepX * fx));
        const py = Math.min(ch - 1, Math.floor(y0 + stepY * fy));
        if (data[(py * cw + px) * 4 + 3] > ALPHA_THRESHOLD) inked = true;
      }
      if (!inked) continue;

      outX.push(originX + x0 + stepX / 2 + (Math.random() - 0.5) * 2 * JITTER);
      outY.push(originY + y0 + stepY / 2 + (Math.random() - 0.5) * 2 * JITTER);
    }
  }
}

/**
 * The box the text's ink actually occupies, in viewport coordinates.
 *
 * getBoundingClientRect on the element returns its BORDER box, which is the
 * wrong origin in two ways: it includes padding (so an indented line reports
 * a left edge to the left of where its text starts) and its height is the
 * line box, not the font's content area. A Range over the element's contents
 * returns the text itself -- exact left edge, exact width, and the content
 * area the browser laid the glyphs into -- which is what the mask has to
 * match. It also resolves block versus inline for free: a block span is as
 * wide as its container, its text is not.
 */
function inkRect(el: HTMLElement, cs: CSSStyleDeclaration): DOMRect | null {
  if (typeof document.createRange === "function") {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    if (r.width >= 1 && r.height >= 1) return r;
  }

  // Fallback: derive the content box from the border box by hand.
  const b = el.getBoundingClientRect();
  const left = b.left + num(cs.borderLeftWidth) + num(cs.paddingLeft);
  const top = b.top + num(cs.borderTopWidth) + num(cs.paddingTop);
  const width = b.width - num(cs.paddingLeft) - num(cs.paddingRight);
  const height = b.height - num(cs.paddingTop) - num(cs.paddingBottom);
  if (width < 1 || height < 1) return null;
  return { left, top, width, height } as DOMRect;
}

function num(value: string): number {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Draw `text` with tracking applied, left-aligned at `x`.
 *
 * ctx.letterSpacing is Chromium-only. Without a fallback the mask is drawn
 * untracked while the DOM text is tracked, so the two disagree on width by
 * roughly a character per 30 -- enough to pull the particle field out of
 * register with the type it is supposed to be standing in for. When the
 * native property is missing, advance the pen manually instead.
 */
function fillTracked(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number
): void {
  if (tracking === 0 || hasNativeLetterSpacing(ctx)) {
    ctx.fillText(text, x, y);
    return;
  }
  let pen = x;
  for (const ch of text) {
    ctx.fillText(ch, pen, y);
    pen += ctx.measureText(ch).width + tracking;
  }
}

function hasNativeLetterSpacing(ctx: CanvasRenderingContext2D): boolean {
  return "letterSpacing" in ctx;
}

function applyLetterSpacing(
  ctx: CanvasRenderingContext2D,
  value: string
): void {
  // Chromium only. The fallback costs a little horizontal accuracy on the
  // nav, which is invisible because the particles fade as the text arrives.
  const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ("letterSpacing" in c) c.letterSpacing = value;
}

function pack(outX: number[], outY: number[]): MaskSample {
  const count = outX.length;
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    x[i] = outX[i];
    y[i] = outY[i];
  }
  return { x, y, count };
}

/**
 * Cell size for a given font size. Larger type gets proportionally larger
 * cells, so the hero and the nav both decompose into legible character
 * material instead of the nav dissolving into two stray dots.
 */
function cellFor(fontSize: number): number {
  return Math.max(3.6, Math.min(7, fontSize * 0.04 + 3.2));
}

/**
 * Sample the ink of live DOM elements, in viewport coordinates.
 *
 * Because it measures the real rendered text, particles land exactly where
 * the real navigation and hero will be, which is what makes the handoff from
 * canvas to DOM invisible. Each element is rasterised into its own box, so
 * cost scales with the type on screen rather than with the viewport.
 */
export function sampleElements(
  els: HTMLElement[],
  maxPoints?: number
): MaskSample {
  return fitToBudget((scale) => collectElements(els, scale), maxPoints);
}

/**
 * Grid sampling produces however many points the shape needs, which is not
 * necessarily a number the particle budget can pay for. Rather than truncate
 * the sample -- which starves whichever elements happen to come last, and is
 * how the mobile hero lost its bottom three lines -- coarsen the grid and
 * resample. Point count scales with the inverse square of cell size, so one
 * corrective pass is normally enough.
 */
function fitToBudget(
  collect: (cellScale: number) => MaskSample,
  maxPoints?: number
): MaskSample {
  let sample = collect(1);
  if (!maxPoints || sample.count <= maxPoints) return sample;

  for (let attempt = 0; attempt < 3 && sample.count > maxPoints; attempt++) {
    const scale = Math.sqrt(sample.count / maxPoints) * 1.04;
    sample = collect(scale);
  }
  return sample;
}

function collectElements(els: HTMLElement[], cellScale: number): MaskSample {
  const outX: number[] = [];
  const outY: number[] = [];

  for (const el of els) {
    const text = el.textContent ?? "";
    if (!text.trim()) continue;

    const cs = getComputedStyle(el);
    const size = parseFloat(cs.fontSize);
    const rect = inkRect(el, cs);
    if (!rect) continue;

    const pad = size * 0.35;
    const boxW = rect.width + pad * 2;
    const boxH = rect.height + pad * 2;

    const tracking =
      cs.letterSpacing === "normal" || !cs.letterSpacing ? 0 : num(cs.letterSpacing);

    const ctx = getScratch(boxW, boxH);
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}`;
    applyLetterSpacing(ctx, `${tracking}px`);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";

    // The Range height is the font's content area, so the baseline sits at
    // the ascent's share of it. Taking the ratio from the canvas metrics
    // rather than their absolute values keeps this correct even where the
    // two engines disagree slightly on font bounds.
    const m = ctx.measureText(text);
    const fa = m.fontBoundingBoxAscent;
    const fd = m.fontBoundingBoxDescent;
    const ascentRatio = fa && fd ? fa / (fa + fd) : 0.8;

    fillTracked(ctx, text, pad, pad + rect.height * ascentRatio, tracking);

    applyLetterSpacing(ctx, "0px");
    harvestGrid(
      ctx,
      boxW,
      boxH,
      cellFor(size) * cellScale,
      rect.left - pad,
      rect.top - pad,
      outX,
      outY
    );
  }

  return pack(outX, outY);
}

export interface TextSpec {
  lines: string[];
  fontStack: string;
  weight: number;
  /** Fraction of viewport width the widest line should occupy. */
  widthRatio: number;
  centerX: number;
  centerY: number;
  tracking: number;
  lineHeight: number;
  maxWidth: number;
}

/**
 * Sample a string that has no DOM node, sized to fit a target width.
 * Used for the JO'S PORTFOLIO wordmark.
 */
export function sampleText(spec: TextSpec, maxPoints?: number): MaskSample {
  return fitToBudget((scale) => collectText(spec, scale), maxPoints);
}

function collectText(spec: TextSpec, cellScale: number): MaskSample {
  const target = Math.min(spec.maxWidth, window.innerWidth * spec.widthRatio);

  // Two-pass fit against the widest line.
  const probe = getScratch(8, 8);
  const ref = 100;
  probe.font = `${spec.weight} ${ref}px ${spec.fontStack}`;
  applyLetterSpacing(probe, `${spec.tracking * ref}px`);
  let widest = 1;
  for (const line of spec.lines) {
    widest = Math.max(widest, probe.measureText(line).width);
  }
  applyLetterSpacing(probe, "0px");
  const size = Math.max(14, (ref * target) / widest);

  const outX: number[] = [];
  const outY: number[] = [];
  const lineH = size * spec.lineHeight;
  const blockTop = spec.centerY - (lineH * spec.lines.length) / 2;

  for (let i = 0; i < spec.lines.length; i++) {
    const boxW = target + size * 0.8;
    const boxH = size * 1.5;

    const ctx = getScratch(boxW, boxH);
    ctx.font = `${spec.weight} ${size}px ${spec.fontStack}`;
    applyLetterSpacing(ctx, `${spec.tracking * size}px`);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(spec.lines[i], boxW / 2, boxH / 2);
    applyLetterSpacing(ctx, "0px");

    harvestGrid(
      ctx,
      boxW,
      boxH,
      cellFor(size) * cellScale,
      spec.centerX - boxW / 2,
      blockTop + lineH * i + lineH / 2 - boxH / 2,
      outX,
      outY
    );
  }

  return pack(outX, outY);
}
