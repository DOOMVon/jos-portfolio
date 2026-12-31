import { MAX_DPR } from "./glyph/config";
import { createLoop } from "./glyph/ticker";
import { accent } from "./theme";
import picture from "@/public/foil/leaf.webp";

/** Gold leaf by brightness, measured from photos of real foil: brown in the shade, cream in the light. */
const RAMP = [
  [0, 58, 30, 2],
  [45, 83, 45, 6],
  [91, 126, 86, 18],
  [133, 173, 132, 34],
  [162, 200, 161, 50],
  [187, 221, 188, 70],
  [216, 245, 220, 104],
  [231, 251, 236, 140],
  [255, 254, 252, 222],
];

const TONES = new Uint32Array(256).map((_, at) => {
  const i = Math.max(
    1,
    RAMP.findIndex(([level]) => level >= at)
  );
  const [low, high] = [RAMP[i - 1], RAMP[i]];
  const t = (at - low[0]) / (high[0] - low[0]);
  const [r, g, b] = [1, 2, 3].map((c) => Math.round(low[c] + (high[c] - low[c]) * t));
  return (255 << 24) | (b << 16) | (g << 8) | r;
});

/** Behind the white text the foil stays this deep, where white has a contrast of 4.5 or more. */
const BEHIND = 97;
/** How far from the text the light may be at its brightest again, in pixels. */
const CLEAR = 13;
const BEVEL = 1.5;
const SPAN = 256;
const WRAP = SPAN - 1;

/** Which way every speck of the foil leans, across and down. The same on every visit. */
function grind(): Float32Array {
  let seed = 9;
  const rough = new Float32Array(SPAN * SPAN).map(() => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32 - 0.5;
  });
  const at = (from: Float32Array, x: number, y: number) =>
    from[(y & WRAP) * SPAN + (x & WRAP)];
  const height = rough.map((v, i) => {
    const [x, y] = [i % SPAN, (i / SPAN) | 0];
    const around =
      at(rough, x + 1, y) +
      at(rough, x - 1, y) +
      at(rough, x, y + 1) +
      at(rough, x, y - 1);
    return (v * 2 + around) / 6;
  });
  const lean = new Float32Array(SPAN * SPAN * 2);
  for (let i = 0; i < SPAN * SPAN; i++) {
    const [x, y] = [i % SPAN, (i / SPAN) | 0];
    lean[i * 2] = (at(height, x + 1, y) - height[i]) * 1.9;
    lean[i * 2 + 1] = (at(height, x, y + 1) - height[i]) * 1.9;
  }
  return lean;
}

let grain: Float32Array | null = null;

const clamp = (v: number, most: number) => Math.max(-most, Math.min(most, v));
/** Where the light lies for a cursor this many widths away. It never leaves the foil. */
const reach = (off: number) => clamp(off / (1 + Math.abs(off) * 0.6), 0.55);

/** A piece of gold foil. Its light follows the cursor, and rests when the cursor does. */
export function layFoil(canvas: HTMLCanvasElement, still: boolean): () => void {
  const pen = canvas.getContext("2d");
  if (!pen) return () => {};
  const lean = (grain ??= grind());
  let frame = new ImageData(1, 1);
  let pixels = new Uint32Array(1);
  /** How far every pixel is from a light in the middle, folds and grain included. */
  let across = new Float32Array(0);
  let down = new Float32Array(0);
  let shade = new Float32Array(0);
  /** The brightest each pixel may get. */
  let limit = new Float32Array(0);
  let [x, y] = [0.22, -0.12];
  let [toX, toY] = [x, y];

  const draw = () => {
    for (let i = 0; i < pixels.length; i++) {
      const u = across[i] - x * 1.15;
      const v = down[i] - y * 1.5;
      const level = shade[i] + 164 / (1 + u * u * 2.3 + v * v * 6.8);
      pixels[i] = TONES[level < 0 ? 0 : level > limit[i] ? limit[i] | 0 : level | 0];
    }
    pen.putImageData(frame, 0, 0);
  };

  const fit = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
    const width = (canvas.width = Math.round(w * dpr));
    const height = (canvas.height = Math.round(h * dpr));
    frame = new ImageData(width, height);
    pixels = new Uint32Array(frame.data.buffer);
    across = new Float32Array(width * height);
    down = new Float32Array(width * height);
    shade = new Float32Array(width * height);
    limit = new Float32Array(width * height);
    const style = getComputedStyle(canvas.parentElement!);
    const besideText = w / 2 - parseFloat(style.paddingLeft);
    const aboveText = parseFloat(style.fontSize) * 0.42;
    const long = Math.max(w, h * 1.6);
    const edge = BEVEL * dpr;
    for (let i = 0; i < pixels.length; i++) {
      const [px, py] = [i % width, (i / width) | 0];
      const [cx, cy] = [px / dpr, py / dpr];
      const g = ((py & WRAP) * SPAN + (px & WRAP)) * 2;
      // The sheet is not quite flat, so the light lies over it in soft folds.
      const fold =
        Math.sin(cx * 0.031 + cy * 0.018) * 0.16 +
        Math.sin(cx * 0.013 - cy * 0.04 + 2) * 0.14;
      across[i] = ((cx - w / 2) / long) * 1.15 + lean[g];
      down[i] = (cy / h - 0.5) * 1.5 + fold + lean[g + 1];
      const speck = lean[g] * 46 - lean[g + 1] * 34;
      shade[i] = 88 + speck;
      const away = Math.hypot(
        Math.max(0, Math.abs(cx - w / 2) - besideText),
        Math.max(0, Math.abs(cy - h / 2) - aboveText)
      );
      const open = Math.min(1, away / CLEAR);
      limit[i] = Math.min(
        255,
        BEHIND + speck * 0.3 + open * open * (3 - 2 * open) * 152
      );
      // Pressed edges: the top and left catch the light, the others lose it.
      const lit = Math.min(px, py);
      const dark = Math.min(width - 1 - px, height - 1 - py);
      if (Math.min(lit, dark) < edge) shade[i] += lit <= dark ? 48 : -58;
    }
    draw();
  };

  const loop = createLoop((_, dt) => {
    const follow = Math.min(1, dt * 9);
    x += (toX - x) * follow;
    y += (toY - y) * follow;
    draw();
    if (Math.abs(toX - x) + Math.abs(toY - y) < 0.002) loop.sleep();
  });

  const aim = ({ clientX, clientY }: PointerEvent) => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    if (top + height < 0 || top > window.innerHeight) return;
    if (canvas.checkVisibility?.({ opacityProperty: true }) === false) return;
    toX = reach((clientX - left - width / 2) / width);
    toY = reach((clientY - top - height / 2) / (height * 4));
    loop.wake();
  };

  const observer = new ResizeObserver(fit);
  observer.observe(canvas);
  if (!still) {
    window.addEventListener("pointermove", aim, { passive: true });
    window.addEventListener("pointerdown", aim, { passive: true });
  }
  return () => {
    observer.disconnect();
    window.removeEventListener("pointermove", aim);
    window.removeEventListener("pointerdown", aim);
    loop.sleep();
  };
}

/** The tone of a letter in gold. It changes as the letter travels or turns, so it glints on the way. */
export function flake(seed: number, x: number, y: number, turn = 0): number {
  const facing =
    Math.sin(seed * 41 + x * 0.021 + turn * 1.7) * Math.cos(seed * 17 - y * 0.027);
  return facing > 0.62 ? 2 : facing > -0.12 ? 1 : 0;
}

let sheet: HTMLImageElement | null = null;

/** Fetches the foil for paper. Without it, plain gold does. */
export async function fetchLeaf(): Promise<void> {
  if (sheet) return;
  const image = new Image();
  image.src = picture.src;
  await image.decode().then(
    () => (sheet = image),
    () => {}
  );
}

/** What to draw with on paper. */
export function leaf(pen: CanvasRenderingContext2D): CanvasPattern | string {
  const pattern = sheet && pen.createPattern(sheet, "repeat");
  pattern?.setTransform(new DOMMatrix().scale(0.5));
  return pattern ?? accent();
}

/** The foil behind a marked sentence, stretched over all of its lines as CSS does it. */
export const leafSheet = () => sheet;
