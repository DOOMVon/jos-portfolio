import { flake } from "./foil";
import { frontAtlas, goldAtlases, type GlyphAtlas } from "./glyph/atlas";
import { CHARSET, MAX_DPR } from "./glyph/config";
import { createLoop } from "./glyph/ticker";
import { front, golds, isDay, keepLight, setDay } from "./theme";

/** Letters along the edge, in pixels. */
const CELL = 10;
const LETTER = 21;
/** How many rows of letters reach over the edge, on either side. */
const ROWS = 8;
/** How ragged the edge is, and how far the line is pulled before it is all of that. */
const RAGGED = 46;
const OPENS = 60;
/** Let go beyond this share of the page and it falls. Above it, the line springs back. */
const ENOUGH = 0.28;
const FLICK = 900;
/** Pixels a second, and per second. A line that was only touched falls slower, to be seen. */
const THROWN = { gravity: 5200, most: 2300 };
const TOUCHED = { gravity: 2600, most: 1350 };
const SPRING = { k: 190, c: 17 };
/** A press that moves less than this is a click. */
const CLICK = 6;
/** The chance a letter on the edge comes loose in a frame, and the most in the air. */
const SHED = 0.02;
const FALLING_MOST = 400;
/** Frames longer than this on average, and the edge gets less sharp. In seconds. */
const SLOW = 1 / 45;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (v: number) => {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};

interface Falling {
  x: number;
  y: number;
  vx: number;
  vy: number;
  seed: number;
  life: number;
}

export interface Hands {
  press: (x: number, y: number) => void;
  move: (x: number, y: number) => void;
  /** Without `keep` the line goes back, whatever happened. */
  release: (keep?: boolean) => void;
  /** All by itself, for a key. */
  drop: () => void;
  destroy: () => void;
}

/**
 * The other light hangs rolled up in the header line. Pulling the line down brings it
 * over the page, and its edge is made of letters.
 */
export function hangLight(
  ribbon: HTMLElement,
  layer: HTMLElement,
  still: boolean,
  strike: (x: number, speed: number) => void
): Hands {
  const canvas = layer.querySelector("canvas")!;
  // The hand holds a copy. Safari would not draw the real one again after a transition.
  const cloth = layer.querySelector<HTMLElement>(".ribbon__cloth")!;
  const pen = canvas.getContext("2d");
  const page = document.documentElement;
  const seeds = new Float32Array(4096).map(() => Math.random());

  let act: "off" | "held" | "falling" | "back" = "off";
  let transition: ViewTransition | null = null;
  let edge: Animation | null = null;
  let w = 0;
  let h = 0;
  let dpr = 1;
  /** Where the line rests, and where the hand took it. */
  let top = 0;
  let from = { x: 0, y: 0 };
  let handX = 0;
  let home = 0;
  let wanted = 0;
  let y = 0;
  let speed = 0;
  let fall = THROWN;
  let clock = 0;
  let wobble = 0;
  let letters: Falling[] = [];
  let pace = 1 / 60;
  let sharpest = MAX_DPR;

  const sharpen = (to: number) => {
    dpr = to;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  };

  /** Height of the line at x: a plucked string at first, a level sheet in the end. */
  const lineAt = (x: number): number => {
    const t = clamp((y - top) / (h - top), 0, 1);
    const side = Math.max(1, x < handX ? handX : w - handX);
    const near = 1 - Math.min(1, Math.abs(x - handX) / side);
    const hung = near ** 1.35 * (1 - t * 0.6) + t * 0.6;
    const level = smooth((t - 0.32) / 0.6);
    const wave = Math.sin(x * 0.012 - clock * 9) * wobble * Math.sin((x / w) * Math.PI);
    return top + (y - top) * (hung * (1 - level) + level) + wave;
  };

  const print = (
    { canvas: sheet, cols, cell }: GlyphAtlas,
    glyph: number,
    x: number,
    at: number,
    size: number,
    turn = 0
  ) => {
    if (!pen) return;
    const cos = Math.cos(turn) * dpr;
    const sin = Math.sin(turn) * dpr;
    pen.setTransform(cos, sin, -sin, cos, x * dpr, at * dpr);
    pen.drawImage(
      sheet,
      (glyph % cols) * cell,
      ((glyph / cols) | 0) * cell,
      cell,
      cell,
      -size / 2,
      -size / 2,
      size,
      size
    );
  };

  const paint = (dt: number) => {
    if (!pen) return;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.globalAlpha = 1;
    pen.clearRect(0, 0, canvas.width, canvas.height);
    const plain = frontAtlas(dpr);
    const gold = goldAtlases(dpr);
    const bold = CHARSET.length;
    let lower = "";
    let upper = "";

    for (let c = 0; c * CELL < w; c++) {
      const x = c * CELL;
      const at = lineAt(x + CELL / 2);
      const open = clamp((at - top) / OPENS, 0, 1);
      const cut = (seed: number, size: number) =>
        Math.round((seed * seed * size * open) / CELL) * CELL;
      const low = Math.round((at - cut(seeds[(c * 7) & 4095], RAGGED)) / CELL) * CELL;
      // What is above the line opens upwards while it is still close.
      const high = Math.max(
        0,
        Math.round(
          (top * (1 - open * 1.4) + seeds[(c * 13) & 4095] * 30 * (1 - open)) / CELL
        ) * CELL
      );
      const below = Math.max(low, open > 0 ? Math.min(top, at) : 0);
      lower += `L${x} ${below}L${x + CELL} ${below}`;
      upper = `L${x + CELL} ${Math.min(high, below)}L${x} ${Math.min(high, below)}${upper}`;
      if (open === 0) continue;

      for (let r = -ROWS; r < ROWS; r++) {
        const row = Math.round(at / CELL) + r;
        const cy = (row + 0.5) * CELL;
        const seed = seeds[(c * 131 + row * 17) & 4095];
        const off = (cy - at) / CELL;
        const dense = off < 0 ? Math.exp(off / 3.2) : Math.exp(-off / 1.6);
        if (seed > dense * 0.95 * open) continue;
        const glyph = bold + (((seed * 9999 + clock * 14 * (0.4 + seed)) | 0) % bold);
        const warm = off >= 0 || seed * 1.9 < dense;
        pen.globalAlpha = Math.min(1, dense * 1.6);
        print(
          warm ? gold[flake(seed, x + clock * 260, cy)] : plain,
          glyph,
          x + CELL / 2,
          cy,
          LETTER
        );
        if (Math.abs(speed) < 500 || letters.length >= FALLING_MOST) continue;
        if (Math.random() > dense * SHED) continue;
        letters.push({
          x: x + Math.random() * CELL,
          y: cy,
          vx: (Math.random() - 0.5) * 260,
          vy: speed * (0.1 + Math.random() * 0.5),
          seed: Math.random(),
          life: 0.7 + Math.random() * 0.5,
        });
      }
    }

    for (const letter of letters) {
      letter.vy += 1500 * dt;
      letter.x += letter.vx * dt;
      letter.y += letter.vy * dt;
      letter.life -= dt * 1.3;
      if (letter.life <= 0) continue;
      const { x, y: at, seed } = letter;
      pen.globalAlpha = letter.life;
      const glyph = bold + (((seed * 1e5) | 0) % bold);
      print(
        gold[flake(seed, x, at)],
        glyph,
        x,
        at,
        LETTER * 1.3,
        at * 0.4 * (seed - 0.5)
      );
    }
    letters = letters.filter(({ life }) => life > 0);

    pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    pen.globalAlpha = 1;
    pen.strokeStyle = golds()[1];
    pen.lineWidth = 1.5;
    pen.beginPath();
    for (let x = 0; x <= w + 8; x += 8) pen.lineTo(x, lineAt(x));
    pen.stroke();

    const path = `path("M0 0${lower}${upper}Z")`;
    (edge?.effect as KeyframeEffect | null)?.setKeyframes({ clipPath: [path, path] });
    const drop = Math.min(lineAt(handX) - top, h);
    const across = home + handX - from.x;
    cloth.style.transform = `translate(${across.toFixed(1)}px, ${(top + drop).toFixed(1)}px)`;
  };

  /** Leaves everything as it was, but for the light. */
  const finish = () => {
    if (act === "off") return;
    act = "off";
    loop.sleep();
    delete ribbon.dataset.held;
    delete layer.dataset.shown;
    canvas.width = canvas.height = 0;
    letters = [];
    edge?.cancel();
    edge = null;
    transition?.skipTransition();
    transition = null;
    window.removeEventListener("wheel", hush);
    keepLight();
  };

  const loop = createLoop((_, dt) => {
    clock += dt;
    pace += (dt - pace) * 0.15;
    if (pace > SLOW && dpr > 1) sharpen((sharpest = 1));
    if (act === "held") {
      const before = y;
      y += (wanted - y) * Math.min(1, dt * 22);
      speed = (y - before) / Math.max(dt, 0.001);
    } else if (act === "falling") {
      speed = Math.min(speed + fall.gravity * dt, Math.max(fall.most, speed));
      y += speed * dt;
      if (y > h + 160) {
        strike(handX, 700);
        finish();
        return;
      }
    } else {
      speed += ((top - y) * SPRING.k - speed * SPRING.c) * dt;
      y += speed * dt;
      if (Math.abs(speed) < 30 && Math.abs(y - top) < 2) {
        setDay(!isDay());
        strike(handX, -500);
        finish();
        return;
      }
    }
    const shaking = Math.min(16, Math.abs(speed) * 0.012);
    wobble += (shaking - wobble) * Math.min(1, dt * 7);
    paint(dt);
  });

  const hush = (event: Event) => event.preventDefault();

  /** Returns whether there is now a line to pull. */
  const begin = (x: number): boolean => {
    if (act !== "off") return false;
    if (still || !pen || !document.startViewTransition) {
      setDay(!isDay());
      keepLight();
      return false;
    }
    act = "held";
    w = page.clientWidth;
    h = window.innerHeight;
    sharpen(Math.min(sharpest, window.devicePixelRatio || 1));
    ({ top, left: home } = ribbon.firstElementChild!.getBoundingClientRect());
    from = { x, y: top };
    handX = x;
    y = wanted = top;
    speed = wobble = 0;
    fall = THROWN;
    ribbon.dataset.held = "true";
    layer.dataset.shown = "true";
    window.addEventListener("wheel", hush, { passive: false });

    const mine = document.startViewTransition(() => setDay(!isDay()));
    transition = mine;
    mine.ready.then(
      () => {
        if (transition !== mine) return;
        // It lasts for as long as this animation does, and this one never runs.
        edge = page.animate(
          { clipPath: ["inset(0 0 100% 0)", "inset(0 0 100% 0)"] },
          { duration: 1000, fill: "both", pseudoElement: "::view-transition-new(root)" }
        );
        edge.pause();
        loop.wake();
      },
      () => undefined
    );
    // The window was resized, hidden, or the browser had enough.
    mine.finished.finally(() => {
      if (transition !== mine) return;
      if (act === "back") setDay(!isDay());
      finish();
    });
    return true;
  };

  return {
    press: (x, at) => {
      if (begin(x)) from = { x, y: at };
    },
    move: (x, at) => {
      if (act !== "held") return;
      handX = clamp(x, 0, w);
      wanted = clamp(top + at - from.y, top, h);
    },
    release: (keep = true) => {
      if (act !== "held") return;
      const pulled = wanted - top;
      const clicked = pulled < CLICK && Math.abs(handX - from.x) < CLICK;
      const goes = clicked || pulled > (h - top) * ENOUGH || speed > FLICK;
      act = keep && goes ? "falling" : "back";
      fall = clicked ? TOUCHED : THROWN;
      if (act === "falling") speed = Math.max(speed, clicked ? 0 : 500);
    },
    drop: () => {
      const { left, width } = ribbon.getBoundingClientRect();
      if (!begin(left + width / 2)) return;
      act = "falling";
      fall = TOUCHED;
    },
    // In the middle of a pull, whatever came down stays.
    destroy: finish,
  };
}
