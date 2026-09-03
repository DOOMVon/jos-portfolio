/*
  Grid sampling rather than random point picking is what makes the result read as typography built out
  of characters. Picking N random points from the ink packs glyphs on top of each other and the word turns...
*/

export interface MaskSample {
  x: Float32Array;
  y: Float32Array;
  count: number;
}

const ALPHA_THRESHOLD = 84;
const CELL_ASPECT = 1.32;
/** Enough to break the lattice, not enough to collide. */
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

/*
  getBoundingClientRect on the element returns its BORDER box, which is the wrong origin in two ways: it
  includes padding (so an indented line reports a left edge to the left of where its text starts) and its...
*/
function inkRect(el: HTMLElement, cs: CSSStyleDeclaration): DOMRect | null {
  if (typeof document.createRange === "function") {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    if (r.width >= 1 && r.height >= 1) return r;
  }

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

/** ctx.letterSpacing is Chromium-only. */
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

function cellFor(fontSize: number): number {
  return Math.max(3.6, Math.min(7, fontSize * 0.04 + 3.2));
}

export function sampleElements(
  els: HTMLElement[],
  maxPoints?: number
): MaskSample {
  return fitToBudget((scale) => collectElements(els, scale), maxPoints);
}

/*
  Rather than truncate the sample -- which starves whichever elements happen to come last,
  and is how the mobile hero lost its bottom three lines -- coarsen the grid and resample.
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
  widthRatio: number;
  centerX: number;
  centerY: number;
  tracking: number;
  lineHeight: number;
  maxWidth: number;
}

export function sampleText(spec: TextSpec, maxPoints?: number): MaskSample {
  return fitToBudget((scale) => collectText(spec, scale), maxPoints);
}

function collectText(spec: TextSpec, cellScale: number): MaskSample {
  const target = Math.min(spec.maxWidth, window.innerWidth * spec.widthRatio);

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
