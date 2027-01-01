import {
  frontAtlas,
  goldAtlases,
  glyphForDepth,
  textGlyph,
  type GlyphAtlas,
} from "../glyph/atlas";
import { ATLAS_FONT_PX, HOLD, MAX_DPR } from "../glyph/config";
import { globeSpot, type Spot } from "../glyph/globe";
import { springStep, warm } from "../glyph/integrator";
import { createParticles, type ParticleBuffer } from "../glyph/particles";
import { drawParticles } from "../glyph/renderer";
import { sampleElements, sampleText, type MaskSample } from "../glyph/targets/textMask";
import { createLoop } from "../glyph/ticker";
import type { HeaderHandle } from "../header";
import { drawFigure } from "../sketch/figure";
import { back, front, mono, onLight, token } from "../theme";
import { did } from "../visit";
import { clamp, Keepsakes, mix, smooth, type Ball, type Quiet } from "./keepsakes";
import { boomAt, rollAt } from "./score";
import { buzz, vibrate, type Sound } from "./sound";

/**
 * drift   pieces of the whole site float in, and scrolling pulls them into a ball
 * hush    half a second of nothing
 * boom    follows the recording, second by second
 * calm    the words are text again and nothing moves
 * stir    a cursor is on the words, and around it they come loose
 * charge  someone holds the stage: the words become the ball again
 * mend    let go too soon, so the words go back
 */
type Act = "drift" | "hush" | "boom" | "calm" | "stir" | "charge" | "mend";

export interface Parts {
  section: HTMLElement;
  stage: HTMLElement;
  /** What shakes. */
  shaker: HTMLElement;
  /** One window high, at the end of the scroll. */
  mark: HTMLElement;
  words: HTMLElement;
  /** The two sentences on the way, letter by letter. */
  lines: HTMLElement[][];
  header: () => HeaderHandle | null;
  sound: Sound;
}

const HUSH_S = { scrolled: 0.5, held: 0.2 };
/** Seconds after the hit: the big words start to leave, and everything has landed. */
const BIG_S = 2.25;
const LANDED_S = { big: 3.55, small: 1.75 };
const FADE_S = 0.32;
/** The recording ends with one more thump. The cards are caught on it. */
const THUMP_S = 3.4;
const SOON_S = 0.62;
/** Scrolled back this far, it all comes apart again. */
const APART = 0.86;
/** The least time the ball takes to form, however fast the scroll. */
const FILL_S = 0.85;
/** Floating stops after this many seconds without a visitor moving. */
const PATIENCE_S = 6;
/**
 * Slower than this, in seconds a frame, and it goes on with fewer letters. A phone that
 * saves power draws 30 frames a second, and fewer letters would not change that.
 */
const SLOW_S = 1 / 27;
const FEWEST = 0.45;
/** This much of the scroll is the end, because not everyone reaches the last pixel. */
const ENOUGH = 0.98;
/** The tightest spring gets shaky with longer steps than this. */
const FINE_S = 1 / 50;
const SPARE = 48;
/** The sound is switched on down here, in pixels from the bottom. */
const SWITCH = 80;
const ABOVE_HEADER = "70";
/** What drifts goes under the header. What a cursor stirs also goes under its label. */
const LAYERS: Partial<Record<Act, string>> = { drift: "", stir: "2" };
/** The size of the letters that stand in for the print. */
const PRINT = 0.33;
/** How far around a cursor the words come loose, against the height of a line. */
const LOOSE = 1.12;
/** The middle of that, where no print is left. The same share is in globals.css. */
const CORE = 0.74;
/** Seconds without a movement before the words rest, even under a cursor. */
const REST_S = 5;
const MEND_S = 0.7;
/** Letters, by the width of the window. */
const LETTERS = { wide: 3000, medium: 2000, narrow: 1500 } as const;
const ROWS = 17;
const BIN = 4;
/** The row somebody runs along. */
const PATH = 6;
const HOME = -1;
const NEAR = 1;
const KNOCKED = 2;
const TOWERING = {
  wide: ["MAKE THE", "IMPACT"],
  narrow: ["MAKE", "THE", "IMPACT"],
};

/** Mountains, 0 to 1. `z` runs from the nearest row to the furthest. */
function ridge(u: number, z: number): number {
  const fold = (v: number) => 1 - Math.abs(Math.sin(v));
  const height =
    fold(u + z * 0.9 + 0.35) * 0.62 +
    fold(u * 2.1 - z * 1.5 + 1.7) * 0.27 +
    fold(u * 4.7 + z * 2.6 + 0.6) * 0.11;
  return Math.pow(height, 1.7);
}

/** A smooth tremble, the same at every frame rate. */
const tremble = (t: number, seed: number) =>
  Math.sin(t * 71 + seed) * 0.6 + Math.sin(t * 113 + seed * 2.7) * 0.4;

/** The end of the page: everything comes back, once, to make three words. */
export class Finale {
  private ctx: CanvasRenderingContext2D;
  private p: ParticleBuffer;
  private atlas: GlyphAtlas | null = null;
  private hot: GlyphAtlas[] = [];
  private loop = createLoop((now, dt) => this.frame(now, dt));
  private dimmer = onLight(() => this.loop.wake());
  private keepsakes = new Keepsakes();

  private w = 1;
  private h = 1;
  private dpr = 1;
  private top = 0;
  private n = 0;
  private words: MaskSample | null = null;
  private giant: MaskSample | null = null;
  /** The keepsake a letter belongs to, or HOME for the land, and its place in there. */
  private owner: Int16Array;
  private ox: Float32Array;
  private oy: Float32Array;
  /** When the ball takes a letter, from 0 to 1. */
  private lift: Float32Array;

  private act: Act = "calm";
  /** Seconds since the act began, by the clock, as the recording plays by it too. */
  private t = 0;
  private since = 0;
  private clock = 0;
  private time = 0;
  private pull = 0;
  private held = 0;
  private spin = 0;
  private power = 1;
  /** The big words are shown once. After that they go straight to their place. */
  private seen = false;
  private big = true;
  /** Set off by scrolling, with everything that floated in it. */
  private whole = true;
  private homeward = false;
  private open = true;
  private pinned = 0;
  private near = 0;
  private inView = false;
  /** Measured for another size of window, or not yet. */
  private stale = true;
  private fresh = true;
  /** What this machine can handle: how sharp, and how many of the letters. */
  private sharp = MAX_DPR;
  private share = 1;
  private pace = 1 / 60;
  private idle = 0;
  private lastY = -1;
  private lastPulse = 0;
  private lastTug = 0;
  private shot = true;
  private sx = 0;
  private sy = 0;
  private ball: Ball = { x: 0, y: 0, r: 0 };
  private hand = { x: 0, y: 0 };
  /** Where the print is gone and the letters are drawn: nowhere, or up to Infinity. */
  private hole = { x: 0, y: 0, r: 0 };
  private over = false;
  private stirred = 0;
  /** The box around the words, their size, and how far the last letter is from a hold. */
  private box = { x: 0, y: 0, w: 0, h: 0, line: 0 };
  private farthest = 0;
  private spot: Spot = { x: 0, y: 0, z: 0 };
  private shown: number[][] = [];
  private spots: Array<Array<{ x: number; y: number }>> = [];
  /** Whose turn it is to be taken: the letter closest to the ball goes first. */
  private turns: number[][] = [];
  private quiet: Quiet[] = [];

  /** The stage shows its words, links and cards. The cards land `after` seconds. */
  onOpen: (open: boolean, after: number) => void = () => {};
  /** It hits, at a point on the stage. */
  onBoom: (power: number, x: number, y: number) => void = () => {};
  /** While it charges, it pulls at what hangs nearby. */
  onTug: (x: number, y: number, amount: number) => void = () => {};
  /** The explosion, a moment after it hits. */
  onPhoto: (canvas: HTMLCanvasElement, x: number, y: number, dpr: number) => void =
    () => {};

  constructor(
    private canvas: HTMLCanvasElement,
    private parts: Parts
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable");
    this.ctx = ctx;
    const most = LETTERS.wide + SPARE;
    this.p = createParticles(most);
    this.owner = new Int16Array(most);
    this.ox = new Float32Array(most);
    this.oy = new Float32Array(most);
    this.lift = new Float32Array(most);
  }

  // ---------------------------------------------------------------- outside

  /** Clears the stage. Until then it simply stands there, finished. */
  arm(): void {
    this.turnTo("drift");
    this.showWords(0);
    this.setOpen(false);
  }

  /** Makes one of the things that drift in. False once all of them are ready. */
  prepare(): boolean {
    return this.keepsakes.prepare(this.parts.mark.offsetWidth);
  }

  see(inView: boolean): void {
    if (inView === this.inView) return;
    this.inView = inView;
    if (inView) {
      if (this.stale) this.lay();
      if (this.act === "drift") this.place();
      this.wake();
      return;
    }
    this.loop.sleep();
    this.parts.sound.hush();
    this.canvas.style.visibility = "hidden";
    this.settle();
  }

  wake(): void {
    if (!this.inView) return;
    this.idle = 0;
    this.loop.wake();
  }

  destroy(): void {
    this.dimmer();
    this.loop.sleep();
    this.parts.header()?.restore();
    this.parts.shaker.style.transform = "";
    this.canvas.style.visibility = "hidden";
    this.parts.words.removeAttribute("data-loose");
    this.showWords(1);
  }

  /** The window changed size. */
  resize(): void {
    this.stale = true;
    if (!this.inView) return;
    this.lay();
    if (this.act === "drift") this.place();
    this.wake();
  }

  /** Straight to the end, for whoever only wants the links. */
  skip(): void {
    this.pinned = performance.now() + 2500;
    if (this.act === "calm" || this.act === "stir" || this.act === "charge") return;
    this.parts.sound.hush();
    if (!this.open) this.setOpen(true);
    this.settle();
  }

  /** A cursor is at this point in the window. True while it is on the words. */
  stir(x: number, y: number): boolean {
    const { act, box } = this;
    if (!this.words || !this.inView || (act !== "calm" && act !== "stir")) return false;
    const at = { x, y: y - this.top };
    this.over =
      at.x > box.x && at.x < box.x + box.w && at.y > box.y && at.y < box.y + box.h;
    if (!this.over) return false;
    if (act === "calm") {
      this.turnTo("stir");
      this.enterWords(0);
      this.hole = { ...at, r: 0 };
      this.stirred = 0;
    }
    this.hand = at;
    this.wake();
    return true;
  }

  leave(): void {
    this.over = false;
  }

  /** Someone holds the stage, at a point in the window. */
  begin(x: number, y: number): boolean {
    const { act, words, p } = this;
    // The words are back a little before the last thunder is over.
    const back = act === "boom" && this.t > this.landed + FADE_S;
    if ((act !== "calm" && act !== "stir" && !back) || !words) return false;
    this.hand = { x, y: y - this.top };
    this.ball = { ...this.hand, r: 0 };
    if (act !== "stir") {
      this.enterWords(0);
      this.hole = { ...this.hand, r: 0 };
    }
    this.big = this.whole = this.over = false;
    this.turnTo("charge");
    this.power = 0;
    this.farthest = 0;
    for (let i = 0; i < words.count; i++) {
      const away = Math.hypot(p.hx[i] - this.hand.x, p.hy[i] - this.hand.y);
      if (away > this.farthest) this.farthest = away;
    }
    this.wake();
    return true;
  }

  aim(x: number, y: number): void {
    this.hand = { x, y: y - this.top };
  }

  /** True if it goes off. */
  release(cancelled: boolean): boolean {
    if (this.act !== "charge") return false;
    if (cancelled || this.power < HOLD.minCharge) {
      this.farthest = Math.min(this.hole.r, this.farthest / CORE);
      this.turnTo("mend");
      this.parts.sound.hush();
      return false;
    }
    this.hush();
    return true;
  }

  // ---------------------------------------------------------------- layout

  private lay(): void {
    const { canvas, parts, p } = this;
    this.stale = false;
    if (this.act === "stir") this.settle();
    // Everything is measured where it belongs, not where it was pulled to.
    this.shake(0, 0);
    for (const letter of parts.lines.flat()) letter.style.transform = "";
    const w = parts.mark.offsetWidth;
    const h = parts.mark.offsetHeight;
    this.w = w;
    this.h = h;
    this.dpr = Math.min(this.sharp, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * this.dpr);
    canvas.height = Math.round(canvas.clientHeight * this.dpr);
    this.atlas = frontAtlas(this.dpr);
    this.hot = goldAtlases(this.dpr);
    this.top = parts.stage.getBoundingClientRect().top;

    const all = w < 640 ? LETTERS.narrow : w < 1024 ? LETTERS.medium : LETTERS.wide;
    const most = Math.round(all * this.share);
    this.n = most;
    p.count = most;

    const narrow = w < 640;
    this.words = this.onStage(
      sampleElements(
        Array.from(parts.words.querySelectorAll<HTMLElement>("[data-glyph-line]")),
        most
      )
    );
    this.giant = sampleText(
      {
        lines: narrow ? TOWERING.narrow : TOWERING.wide,
        fontStack: token("--font-display", "sans-serif"),
        weight: 600,
        widthRatio: narrow ? 0.92 : 0.84,
        maxWidth: Math.min(1600, h * (narrow ? 1.1 : 1.9)),
        centerX: w / 2,
        centerY: h * 0.51,
        tracking: -0.035,
        lineHeight: 0.9,
      },
      most
    );

    const box = parts.stage.getBoundingClientRect();
    const print = parts.words.getBoundingClientRect();
    const right = this.words.x.reduce((most, x) => Math.max(most, x), 0);
    this.box = {
      x: print.left,
      y: print.top - box.top,
      w: right - print.left,
      h: print.height,
      line: print.height / parts.words.childElementCount,
    };
    this.spots = parts.lines.map((letters) =>
      letters.map((letter) => {
        const { left, top, width, height } = letter.getBoundingClientRect();
        return { x: left - box.left + width / 2, y: top - box.top + height / 2 };
      })
    );
    this.rest();
    const { ball } = this;
    this.turns = this.spots.map((line) => {
      const far = line.map(({ x, y }) => Math.hypot(x - ball.x, y - ball.y));
      const sorted = [...far].sort((a, b) => a - b);
      return far.map((v) => sorted.indexOf(v));
    });
    const size = parts.lines[0][0]?.offsetHeight ?? 0;
    this.quiet = this.spots.map((line) => {
      const across = line.map(({ x }) => x);
      const down = line.map(({ y }) => y);
      return {
        left: Math.min(...across) - size * 0.5,
        right: Math.max(...across) + size * 0.5,
        top: Math.min(...down) - size * 0.6,
        bottom: Math.max(...down) + size * 0.6,
      };
    });
    this.quiet.push({
      left: w / 2 - 120,
      right: w / 2 + 120,
      top: h - SWITCH,
      bottom: h,
    });
    this.shown = parts.lines.map((letters) => letters.map(() => -1));
  }

  private onStage(sample: MaskSample): MaskSample {
    for (let i = 0; i < sample.count; i++) sample.y[i] -= this.top;
    return sample;
  }

  private rest(): void {
    this.ball = { x: this.w / 2, y: this.h * 0.45, r: 0 };
  }

  private get full(): number {
    return Math.min(this.h * 0.27, this.w * 0.36, 340);
  }

  /** Gives every letter a place on the land, or inside something that floats. */
  private place(): void {
    const { p, w, h, n } = this;
    this.rest();
    this.keepsakes.gather(w);
    this.keepsakes.place(w, h, this.ball, this.quiet);
    const { items } = this.keepsakes;
    const share = items.length > 0 ? 0.36 : 0;
    const land = Math.round(n * (1 - share));
    const at = this.land(land);
    for (let i = at; i < n; i++) {
      const owner = items.length > 0 ? i % items.length : HOME;
      const item = items[owner];
      this.owner[i] = item ? owner : HOME;
      this.ox[i] = item ? (p.seed[i] - 0.5) * item.w : 0;
      this.oy[i] = item ? (Math.random() - 0.5) * item.h : 0;
      this.lift[i] = (item?.leaves ?? 0.4) + 0.1 + Math.random() * 0.06;
      p.hx[i] = item?.hx ?? w / 2;
      p.hy[i] = item?.hy ?? h * 1.1;
      p.depth[i] = 0.3 + p.seed[i] * 0.5;
      p.targetAlpha[i] = 0;
    }
    this.fresh = true;
  }

  private rowAt(row: number, x: number): number {
    const { w, h } = this;
    const z = row / (ROWS - 1);
    const across = (x / w) * (w < 640 ? 1.8 : 3.3);
    return (
      h * (1.012 - 0.2 * Math.pow(z, 0.8)) - h * (0.035 + 0.17 * z) * ridge(across, z)
    );
  }

  /** Letters in rows, near to far. A nearer hill hides what is behind it. */
  private land(count: number): number {
    const { p, w, h, atlas } = this;
    if (!atlas) return 0;
    let gap = ((w * 1.1) / count) * ROWS * 0.72;
    let i = 0;
    // The number of letters that end up hidden is not known beforehand.
    for (let pass = 0; pass < 4; pass++) {
      i = 0;
      const highest = new Float32Array(Math.ceil((w * 1.1) / BIN) + 8).fill(h * 2);
      for (let row = 0; row < ROWS; row++) {
        const z = row / (ROWS - 1);
        const step = gap * mix(1.3, 0.8, z);
        const found: number[] = [];
        for (let x = -w * 0.04 + (row % 2) * step * 0.5; x < w * 1.04; x += step) {
          const y = this.rowAt(row, x);
          const bin = Math.round((x + w * 0.04) / BIN) + 2;
          if (y < highest[bin] - 3) found.push(x, y, bin);
        }
        for (let k = 0; k < found.length; k += 3) {
          const [x, y, bin] = [found[k], found[k + 1], found[k + 2]];
          for (let b = bin - 2; b <= bin + 2; b++) {
            highest[b] = Math.min(highest[b], y);
          }
          if (i >= count) continue;
          // The light comes from the left, as on the landing.
          const slope = (this.rowAt(row, x - 6) - this.rowAt(row, x + 6)) / 12;
          const light = clamp(0.36 - slope * 1.15);
          this.owner[i] = HOME;
          p.hx[i] = x;
          p.hy[i] = y;
          p.depth[i] = 0.12 + light * 0.8;
          p.targetAlpha[i] = mix(1, 0.55, z) * (0.22 + light * 0.78);
          p.scale[i] = mix(0.42, 0.3, z);
          p.glyph[i] = glyphForDepth(atlas, p.depth[i], p.seed[i]);
          this.lift[i] = 0.1 + (Math.abs(x - w / 2) / (w / 2)) * 0.6 + p.seed[i] * 0.1;
          i++;
        }
      }
      if (i > count * 0.94 && i < count) break;
      gap *= i >= count ? 1.06 : Math.max(0.6, i / count);
    }
    return i;
  }

  // ---------------------------------------------------------------- the acts

  private turnTo(act: Act): void {
    this.act = act;
    this.t = 0;
    this.since = performance.now();
    this.canvas.style.zIndex = LAYERS[act] ?? ABOVE_HEADER;
    if (act === "calm" || act === "drift") {
      this.hole.r = 0;
      this.parts.words.removeAttribute("data-loose");
    }
  }

  private setOpen(open: boolean, after = SOON_S): void {
    this.open = open;
    this.onOpen(open, after);
  }

  private showWords(share: number): void {
    this.parts.words.style.setProperty("--words", share.toFixed(3));
  }

  /** Takes the print away in a circle, or all of it. The letters are drawn there. */
  private loosen(x: number, y: number, r: number): void {
    const { words } = this.parts;
    const partly = r >= 1 && r < Infinity;
    this.hole = { x, y, r };
    this.showWords(r === Infinity ? 0 : 1);
    words.toggleAttribute("data-loose", partly);
    if (!partly) return;
    const [left, top] = [x - this.box.x, y - this.box.y].map((v) => v.toFixed(1));
    words.style.setProperty("--loose", `${r.toFixed(1)}px at ${left}px ${top}px`);
  }

  /** How little print is left where a letter belongs: 1 is none. */
  private looseness(i: number): number {
    const { p, hole } = this;
    if (i >= (this.words?.count ?? 0) || hole.r < 1) return 0;
    const d = Math.hypot(p.hx[i] - hole.x, p.hy[i] - hole.y) / hole.r;
    return 1 - clamp((d - CORE) / (1 - CORE));
  }

  /** Comes at once, because the print is gone at once, and leaves softly. */
  private show(i: number, alpha: number, dt: number): void {
    const { p } = this;
    const soft = alpha > p.alpha[i] ? 1 : Math.min(1, dt * 10);
    p.alpha[i] += (alpha - p.alpha[i]) * soft;
  }

  /** Puts everything where it belongs without playing it. */
  private settle(): void {
    if (this.act === "calm") return;
    this.shake(0, 0);
    this.parts.header()?.restore();
    this.pull = 0;
    this.turnTo(this.open ? "calm" : "drift");
    this.showWords(this.open ? 1 : 0);
  }

  /** The letters stand exactly where the words are printed, in place of the print or not. */
  private enterWords(shown = 1): void {
    const { p, words, atlas } = this;
    if (!words || !atlas) return;
    p.count = this.n;
    p.heat.fill(0);
    for (let i = 0; i < this.n; i++) {
      const there = i < words.count;
      p.hx[i] = p.x[i] = p.tx[i] = there ? words.x[i] : this.w / 2;
      p.hy[i] = p.y[i] = p.ty[i] = there ? words.y[i] : this.h / 2;
      p.vx[i] = p.vy[i] = p.rot[i] = p.vrot[i] = 0;
      p.alpha[i] = there ? shown : 0;
      p.targetAlpha[i] = there ? 1 : 0;
      p.scale[i] = PRINT;
      p.hit[i] = 0;
      p.depth[i] = 0.3 + p.seed[i] * 0.5;
      p.glyph[i] = glyphForDepth(atlas, p.depth[i], p.seed[i]);
    }
    this.showWords(1 - shown);
  }

  private comeApart(): void {
    this.enterWords();
    this.place();
    this.fresh = false;
    this.turnTo("drift");
    this.pull = APART;
    this.setOpen(false);
  }

  private hush(): void {
    const { sound } = this.parts;
    this.turnTo("hush");
    if (this.whole) this.power = 1;
    else this.loosen(this.ball.x, this.ball.y, Infinity);
    sound.hush();
    sound.boom(this.power, this.pause);
    vibrate(0);
    this.shake(0, 0);
  }

  private get pause(): number {
    return this.whole ? HUSH_S.scrolled : HUSH_S.held;
  }
  private get landed(): number {
    return this.big ? LANDED_S.big : LANDED_S.small;
  }

  private explode(): void {
    const { p, ball, parts, w, h, power } = this;
    this.turnTo("boom");
    this.shot = this.homeward = false;
    this.seen = true;
    did("booms");
    buzz(power);
    this.onBoom(power, ball.x, ball.y);

    const reach = Math.hypot(w, h) * (1.1 + power * 1.1);
    const back = this.big ? this.giant : this.words;
    for (let i = 0; i < this.n; i++) {
      const dx = p.x[i] - ball.x;
      const dy = p.y[i] - ball.y;
      const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.9;
      const near = Math.random() < 0.13;
      // Most of it hangs in the air for a moment, some leaves the window at once.
      const v = reach * (0.07 + Math.random() ** 1.5 * 1.3) * (near ? 2 : 1);
      p.vx[i] = Math.cos(a) * v;
      p.vy[i] = Math.sin(a) * v;
      p.vrot[i] = (Math.random() - 0.5) * 22;
      p.hit[i] = near ? NEAR : 0;
      p.alpha[i] = 1;
      const there = back !== null && i < back.count;
      p.tx[i] = there ? back.x[i] : p.x[i];
      p.ty[i] = there ? back.y[i] : p.y[i];
      p.targetAlpha[i] = there ? 1 : 0;
      p.delay[i] = this.big
        ? 0.52 + Math.random() * 0.45
        : this.landed - 1.05 + (p.tx[i] / w) * 0.25 + Math.random() * 0.12;
    }
    if (this.whole) this.keepsakes.burst(ball, reach * 0.75);
    this.knock();
  }

  /** The header loses its letters too. */
  private knock(): void {
    const { p, ball, atlas, power, top } = this;
    const header = this.parts.header();
    if (!header || !atlas || power < 0.5) return;
    p.count = this.n;
    for (const { char, x, y, size } of header.letters()) {
      if (p.count >= p.capacity) break;
      const i = p.count++;
      const away = x - ball.x;
      p.x[i] = p.tx[i] = x;
      p.y[i] = p.ty[i] = y - top;
      p.vx[i] = away * (0.5 + Math.random() * 0.7);
      p.vy[i] = -(180 + Math.random() * 420) * power;
      p.vrot[i] = (Math.random() - 0.5) * 18;
      p.rot[i] = 0;
      p.alpha[i] = 1;
      p.targetAlpha[i] = 1;
      p.glyph[i] = textGlyph(atlas, char);
      p.u[i] = size / ATLAS_FONT_PX;
      p.scale[i] = p.u[i];
      p.hit[i] = KNOCKED;
      p.delay[i] = 1.1 + Math.random() * 0.25;
    }
    header.knock(ball.x, power);
  }

  // ---------------------------------------------------------------- frames

  private frame(now: number, dt: number): void {
    const { parts, h } = this;
    this.clock = now;
    const box = parts.section.getBoundingClientRect();
    this.top = parts.stage.getBoundingClientRect().top;
    // Where an address bar folds away, the page ends a little before the mark.
    const last = document.documentElement.scrollHeight - window.innerHeight;
    const run = Math.min(parts.mark.offsetTop, last - window.scrollY - box.top);
    const at = clamp(-box.top / Math.max(1, run));
    this.near = clamp(1 - box.top / h);

    if (this.near === 0 && this.act === "drift") {
      parts.sound.hush();
      this.settle();
      this.canvas.style.visibility = "hidden";
      this.loop.sleep();
      return;
    }

    if (window.scrollY !== this.lastY) {
      this.lastY = window.scrollY;
      this.idle = 0;
    } else this.idle += dt;

    if (this.act === "calm" || this.act === "stir") {
      if (at > ENOUGH) this.pinned = 0;
      if (at < APART && this.pinned < now) this.comeApart();
      else if (this.act === "calm") {
        this.canvas.style.visibility = "hidden";
        this.loop.sleep();
        return;
      }
    } else if (this.open && this.act !== "charge" && at < APART && this.pinned < now) {
      parts.sound.hush();
      parts.header()?.restore();
      this.comeApart();
    }

    this.t = Math.max(0, (now - this.since) / 1000);
    this.canvas.style.visibility = "visible";
    if (this.act === "drift") this.drift(dt, at);
    else if (this.act === "hush") this.hold(dt);
    else if (this.act === "stir") this.fidget(dt);
    else if (this.act === "charge") this.charge(dt);
    else if (this.act === "mend") this.mend(dt);
    else this.boom(dt);
    warm(this.p, dt);
    this.draw();

    const flow = this.flow;
    if (this.act === "drift" && flow === 0 && this.idle > PATIENCE_S + 1.5) {
      this.loop.sleep();
    }
  }

  /** 1 while someone is there, 0 once the page has been left alone. */
  private get flow(): number {
    return clamp(1 - (this.idle - PATIENCE_S) / 1.2);
  }

  /** While there is only drifting, nobody misses some sharpness or a few letters. */
  private spare(dt: number): void {
    this.pace += (dt - this.pace) * 0.08;
    if (this.pace < SLOW_S || this.share <= FEWEST || this.pull > 0.15) return;
    if (this.dpr > 1) this.sharp = 1;
    else this.share *= 0.67;
    this.pace = 1 / 60;
    this.lay();
    this.place();
  }

  private drift(dt: number, at: number): void {
    this.spare(dt);
    const { p, ball, near, parts, w, h } = this;
    const most = dt / FILL_S;
    this.pull += clamp(at - this.pull, -most * 2, most);
    const pull = clamp((this.pull - 0.04) / 0.92);
    const flow = this.flow;
    this.time += dt * flow;
    this.spin += dt * (0.5 + pull * 3) * Math.max(flow, 0.0001);

    ball.x = w / 2;
    ball.y = h * 0.45;
    ball.r = this.full * (0.2 + 0.8 * Math.sqrt(this.held));
    this.keepsakes.update(near, pull, this.time, ball, this.top);

    let held = 0;
    const { items } = this.keepsakes;
    const beat = parts.sound.beat ?? this.clock / 1000;
    const loud = rollAt(beat);
    const jitter = pull * pull * 5 * loud;
    for (let i = 0; i < this.n; i++) {
      const k = smooth((pull - this.lift[i]) / 0.17);
      held += k;
      const owner = this.owner[i];
      let hx = p.hx[i];
      let hy = p.hy[i];
      let homeAlpha = owner === HOME ? p.targetAlpha[i] : 0;
      if (owner !== HOME) {
        const item = items[owner];
        if (item) {
          const cos = Math.cos(item.turn) * item.size;
          const sin = Math.sin(item.turn) * item.size;
          hx = item.x + this.ox[i] * cos - this.oy[i] * sin;
          hy = item.y + this.ox[i] * sin + this.oy[i] * cos;
        }
        homeAlpha = 0;
      }
      if (k <= 0) {
        this.goTo(i, hx, hy);
        this.fadeTo(i, homeAlpha, dt);
        continue;
      }
      globeSpot(i, this.n, this.spin, ball.r, this.spot);
      const { x, y, z } = this.spot;
      const front = (z + 1) / 2;
      const swing = Math.sin(k * Math.PI) * (p.seed[i] - 0.3) * 120;
      const shake = jitter * k;
      this.goTo(
        i,
        mix(hx, ball.x + x, k) + swing + (Math.random() - 0.5) * shake,
        mix(hy, ball.y + y, k) - Math.abs(swing) * 0.5 + (Math.random() - 0.5) * shake
      );
      this.fadeTo(i, mix(homeAlpha, 0.1 + 0.9 * front * front, k), dt);
      p.scale[i] += (0.3 + (front - 0.35) * 0.2 * k - p.scale[i]) * Math.min(1, dt * 8);
      p.heat[i] = Math.max(p.heat[i], k * pull * pull);
    }
    this.held = held / this.n;
    p.count = this.n;
    if (this.fresh) {
      this.fresh = false;
      for (let i = 0; i < this.n; i++) {
        p.x[i] = p.tx[i];
        p.y[i] = p.ty[i];
        p.vx[i] = p.vy[i] = p.rot[i] = 0;
        p.alpha[i] = 0;
      }
    }
    springStep(p, dt, 95, 19.5);
    this.untwist(dt);
    if (pull > 0.02) this.reword(520 - pull * 380);

    this.speak(pull);
    parts.sound.rumble(pull * flow);
    this.tremor(pull * pull * pull * 0.34 * loud * flow);
    this.pulse(pull, loud);
    if (pull > 0.25 && this.clock - this.lastTug > 260 && flow > 0) {
      this.lastTug = this.clock;
      parts.header()?.pull(ball.x + (Math.random() - 0.5) * 240, pull * pull * 300);
    }

    if (at > ENOUGH && this.pull > at - 0.005) {
      this.whole = true;
      this.big = !this.seen;
      this.hush();
    }
  }

  private goTo(i: number, x: number, y: number): void {
    this.p.tx[i] = x;
    this.p.ty[i] = y;
  }

  private fadeTo(i: number, alpha: number, dt: number): void {
    const { p } = this;
    p.alpha[i] += (alpha * smooth(this.near * 2.4) - p.alpha[i]) * Math.min(1, dt * 9);
  }

  private untwist(dt: number): void {
    const { p } = this;
    const left = Math.pow(0.02, dt);
    for (let i = 0; i < p.count; i++) p.rot[i] *= left;
  }

  private straighten(dt: number): void {
    const { p } = this;
    const soon = Math.min(1, dt * 7);
    this.untwist(dt);
    for (let i = 0; i < p.count; i++) p.scale[i] += (PRINT - p.scale[i]) * soon;
  }

  private reword(every: number): void {
    const { p, atlas, clock } = this;
    if (!atlas) return;
    for (let i = 0; i < this.n; i++) {
      if (clock - p.lastSwap[i] < every + p.seed[i] * 900) continue;
      p.lastSwap[i] = clock;
      p.glyph[i] = glyphForDepth(atlas, p.depth[i], Math.random());
    }
  }

  /** The two sentences come in, wait, and lose their letters to the ball. */
  private speak(pull: number): void {
    const { parts, spots, turns, shown, ball, near } = this;
    parts.lines.forEach((letters, line) => {
      letters.forEach((letter, i) => {
        const turn = turns[line][i];
        const come =
          line === 0
            ? smooth((near - 0.55 - i * 0.012) / 0.2)
            : smooth((pull - 0.4 - i * 0.004) / 0.07);
        const go = smooth((pull - (line === 0 ? 0.2 : 0.68) - turn * 0.009) / 0.13);
        const state = come * (1 - go) + go * 2;
        if (Math.abs(state - shown[line][i]) < 0.001) return;
        shown[line][i] = state;
        const spot = spots[line][i];
        const [across, down] = [ball.x - spot.x, ball.y - spot.y];
        // An arc, unless the ball is right below it.
        const arc = 50 * (Math.abs(across) / (Math.abs(across) + Math.abs(down) + 1));
        const dx = across * go * go;
        const dy = down * go * go - Math.sin(go * Math.PI) * arc + (1 - come) * 14;
        letter.style.opacity = (come * (1 - smooth((go - 0.7) / 0.3))).toFixed(3);
        letter.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(${(go * go * 2.6 * (i % 2 ? 1 : -1)).toFixed(3)}rad) scale(${(1 - go * 0.75).toFixed(3)})`;
      });
    });
  }

  /** Shakes with the loudness of what is playing. */
  private tremor(level: number): void {
    const most = this.w < 640 ? 13 : 22;
    this.shake(level * most, this.clock / 1000);
  }

  private shake(size: number, t: number): void {
    const { style } = this.parts.shaker;
    if (size < 0.05) {
      if (this.sx !== 0 || this.sy !== 0) style.transform = "";
      this.sx = this.sy = 0;
      return;
    }
    this.sx = tremble(t, 1) * size;
    this.sy = tremble(t, 4) * size;
    const turn = tremble(t * 0.7, 9) * size * 0.00035;
    style.transform = `translate(${this.sx.toFixed(1)}px, ${this.sy.toFixed(1)}px) rotate(${turn.toFixed(5)}rad)`;
  }

  /** A knock in the hand for the strokes of the roll. More of them count as it swells. */
  private pulse(charge: number, loud: number): void {
    if (charge < 0.2 || loud < 0.58 - charge * 0.2) return;
    if (this.clock - this.lastPulse < 110 - charge * 50) return;
    this.lastPulse = this.clock;
    vibrate(Math.round(8 + charge * 24 * loud));
  }

  private hold(dt: number): void {
    const { p, ball } = this;
    const k = clamp(this.t / this.pause);
    const tight = this.power * (this.whole ? 1 : 0.8);
    const r = ball.r * (1 - 0.46 * k * k * tight);
    this.spin += dt * (4 + 14 * k);
    for (let i = 0; i < this.n; i++) {
      globeSpot(i, this.n, this.spin, r, this.spot);
      const front = (this.spot.z + 1) / 2;
      this.goTo(i, ball.x + this.spot.x, ball.y + this.spot.y);
      p.alpha[i] += (0.16 + 0.84 * front - p.alpha[i]) * Math.min(1, dt * 12);
    }
    const steps = Math.max(1, Math.ceil(dt / FINE_S));
    for (let n = 0; n < steps; n++) springStep(p, dt / steps, 420, 41);
    // It turns faster than springs can follow, so they let go or it would not stay round.
    const grip = clamp(this.t / 0.16) ** 2;
    for (let i = 0; i < this.n; i++) {
      p.x[i] = mix(p.x[i], p.tx[i], grip);
      p.y[i] = mix(p.y[i], p.ty[i], grip);
    }
    if (this.whole) this.speak(1);
    if (this.t >= this.pause) this.explode();
  }

  private charge(dt: number): void {
    const { p, ball, hand, parts, w } = this;
    this.power = clamp((this.t * 1000) / HOLD.chargeTime);
    const { power } = this;
    const beat = parts.sound.beat ?? this.clock / 1000;
    const loud = rollAt(beat);
    ball.x += (hand.x - ball.x) * Math.min(1, dt * 14);
    ball.y += (hand.y - ball.y) * Math.min(1, dt * 14);
    ball.r = Math.min(HOLD.radius, w * 0.3) * (0.7 + power * 0.3);
    this.spin += dt * (0.9 + power * 4);
    const jitter = power * power * 6 * loud;
    const { words } = this;
    // The print goes as the pull arrives, a moment before a letter has to move.
    const pulled = HOLD.gatherSpeed * this.t;
    const r = pulled > this.farthest ? Infinity : pulled / CORE;
    this.loosen(ball.x, ball.y, Math.max(this.hole.r, r));
    for (let i = 0; i < this.n; i++) {
      if (!words || i >= words.count) continue;
      const reach = Math.hypot(p.hx[i] - ball.x, p.hy[i] - ball.y) / HOLD.gatherSpeed;
      const k = smooth((this.t - reach) / HOLD.gatherTime);
      globeSpot(i, words.count, this.spin, ball.r, this.spot);
      const front = (this.spot.z + 1) / 2;
      this.goTo(
        i,
        mix(p.hx[i], ball.x + this.spot.x, k) + (Math.random() - 0.5) * jitter,
        mix(p.hy[i], ball.y + this.spot.y, k) + (Math.random() - 0.5) * jitter
      );
      this.show(i, this.looseness(i) * mix(1, 0.1 + 0.9 * front * front, k), dt);
      p.heat[i] = Math.max(p.heat[i], k * power);
    }
    springStep(p, dt, 95, 19.5);
    this.straighten(dt);
    this.reword(500 - power * 380);
    parts.sound.rumble(power);
    this.tremor(power * power * power * 0.26 * loud);
    this.onTug(ball.x, ball.y, power * power * dt * 60);
    this.pulse(power, loud);
    if (power > 0.2 && this.clock - this.lastTug > 240) {
      this.lastTug = this.clock;
      parts.header()?.pull(ball.x, (ball.y > 0 ? 1 : -1) * power * 260);
    }
  }

  /** The letters go home, and the print closes behind them, the furthest first. */
  private mend(dt: number): void {
    const { p, hole } = this;
    const r = this.farthest * (1 - smooth(this.t / MEND_S));
    this.loosen(hole.x, hole.y, r);
    for (let i = 0; i < this.n; i++) {
      this.goTo(i, p.hx[i], p.hy[i]);
      this.show(i, this.looseness(i), dt);
    }
    this.shake(0, 0);
    this.straighten(dt);
    springStep(p, dt, 120, 22);
    if (r > 0) return;
    this.parts.header()?.restore();
    this.turnTo("calm");
  }

  /** Under a cursor the letters lean over to it, as they will when it holds them. */
  private fidget(dt: number): void {
    const { p, hand, hole, box, clock } = this;
    const awake = this.over && this.idle < REST_S;
    this.stirred +=
      ((awake ? 1 : 0) - this.stirred) * Math.min(1, dt * (awake ? 8 : 5));
    const follow = Math.min(1, dt * 18);
    this.loosen(
      mix(hole.x, hand.x, follow),
      mix(hole.y, hand.y, follow),
      box.line * LOOSE * this.stirred
    );
    const { x, y, r } = this.hole;
    for (let i = 0; i < this.n; i++) {
      const dx = x - p.hx[i];
      const dy = y - p.hy[i];
      // At the edge a letter keeps its place, or the words could not be read.
      const near = r < 1 ? 0 : smooth(1 - Math.hypot(dx, dy) / r);
      const pull = near * 0.78;
      const sway = Math.sin(clock / 260 + p.seed[i] * 40) * 5 * near;
      this.goTo(
        i,
        p.hx[i] + (dx - dy * 0.55) * pull + sway,
        p.hy[i] + (dy + dx * 0.55) * pull + sway * (p.seed[i] - 0.5)
      );
      p.rot[i] = (p.seed[i] - 0.5) * 1.8 * near;
      p.scale[i] = PRINT + near * 0.17;
      p.heat[i] = Math.max(p.heat[i], near * 1.6);
      this.show(i, this.looseness(i), dt);
    }
    springStep(p, dt, 150, 19);
    this.reword(120);
    if (!awake && this.stirred < 0.01) this.turnTo("calm");
  }

  private boom(dt: number): void {
    const { p, t, big, power } = this;
    const loud = boomAt(t);
    const drag = Math.exp(-3.3 * dt);
    const towering = big && t < BIG_S;

    if (big && !towering && !this.homeward) this.toWords();
    if (!this.open && t >= (big ? BIG_S + 0.4 : 0.55)) {
      this.setOpen(true, big ? THUMP_S - t : SOON_S);
    }

    const nervous = towering ? loud * 7 : 0;
    for (let i = 0; i < p.count; i++) {
      if (t < p.delay[i]) {
        p.vx[i] *= drag;
        p.vy[i] = p.vy[i] * drag + (p.hit[i] === KNOCKED ? 900 * dt : 0);
        p.x[i] += p.vx[i] * dt;
        p.y[i] += p.vy[i] * dt;
        p.rot[i] += p.vrot[i] * dt;
        p.vrot[i] *= drag;
        if (p.hit[i] === NEAR) {
          p.scale[i] += (1.3 + p.seed[i] * 2 - p.scale[i]) * Math.min(1, dt * 5);
          p.alpha[i] = Math.max(0, 0.9 - t * 1.5);
        } else if (p.hit[i] === KNOCKED) {
          p.scale[i] += (p.u[i] * 1.3 - p.scale[i]) * Math.min(1, dt * 4);
        }
        continue;
      }
      if (p.targetAlpha[i] === 0) {
        // Dust: there was no place for it in the words.
        p.vx[i] *= drag;
        p.vy[i] = p.vy[i] * drag + 420 * dt;
        p.x[i] += p.vx[i] * dt;
        p.y[i] += p.vy[i] * dt;
        p.alpha[i] = Math.max(0, p.alpha[i] - dt * 1.1);
        continue;
      }
      const k = towering ? 118 : 88;
      const c = towering ? 19 : 18.6;
      const tx = p.tx[i] + (nervous > 0.2 ? (Math.random() - 0.5) * nervous : 0);
      const ty = p.ty[i] + (nervous > 0.2 ? (Math.random() - 0.5) * nervous : 0);
      p.vx[i] += ((tx - p.x[i]) * k - p.vx[i] * c) * dt;
      p.vy[i] += ((ty - p.y[i]) * k - p.vy[i] * c) * dt;
      p.x[i] += p.vx[i] * dt;
      p.y[i] += p.vy[i] * dt;
      const size = p.hit[i] === KNOCKED ? p.u[i] : towering ? this.bigScale : PRINT;
      p.scale[i] += (size - p.scale[i]) * Math.min(1, dt * 7);
      p.alpha[i] += (p.targetAlpha[i] - p.alpha[i]) * Math.min(1, dt * 7);
      p.rot[i] *= Math.pow(0.0015, dt);
    }
    if (towering) this.reword(900);
    this.keepsakes.fly(dt, this.w, this.h);
    this.tremor(loud * power);

    if (p.count > this.n && t > 1.9) {
      p.count = this.n;
      this.parts.header()?.restore();
    }
    this.finish(this.landed);
  }

  /** The further apart the letters of the big words stand, the bigger they are. */
  private get bigScale(): number {
    return clamp(this.w / 2200, 0.5, 0.78) * Math.pow(this.share, -0.3);
  }

  /** From the big words to the place where the text will be. */
  private toWords(): void {
    const { p, giant, words, w } = this;
    this.homeward = true;
    if (!giant || !words) return;
    for (let i = 0; i < this.n; i++) {
      // The same share of the way through, so an M becomes an M.
      const to = Math.floor((i / Math.max(1, giant.count)) * words.count);
      const there = i < giant.count && to < words.count;
      p.delay[i] = BIG_S + (p.x[i] / w) * 0.28 + p.seed[i] * 0.1;
      p.targetAlpha[i] = there ? 1 : 0;
      if (!there) continue;
      p.tx[i] = words.x[to];
      p.ty[i] = words.y[to];
      p.vx[i] = p.vy[i] = 0;
    }
  }

  /** Hands over from the letters to the text. */
  private finish(at: number): void {
    const share = clamp((this.t - at) / FADE_S);
    if (this.t < at) return;
    this.showWords(share);
    const { p } = this;
    for (let i = 0; i < p.count; i++) p.alpha[i] = Math.min(p.alpha[i], 1 - share);
    if (share < 1 || boomAt(this.t) * this.power > 0.03) return;
    this.shake(0, 0);
    this.parts.header()?.restore();
    this.turnTo("calm");
  }

  // ---------------------------------------------------------------- drawing

  private draw(): void {
    const { ctx, canvas, atlas, p, dpr, act, ball, t, power } = this;
    if (!atlas) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (this.near <= 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, this.sx * dpr, (this.top + this.sy) * dpr);

    if (act === "drift" || (act === "boom" && this.whole)) this.keepsakes.draw(ctx);
    drawParticles(ctx, atlas, p, this.hot);
    if (act === "drift") this.runner();
    if (act !== "boom") return;

    if (!this.shot && t > 0.1) {
      this.shot = true;
      this.onPhoto(canvas, ball.x, ball.y + this.top, dpr);
    }
    ctx.globalAlpha = 1;
    const ring = t / 0.75;
    if (ring < 1) {
      ctx.strokeStyle = front();
      ctx.globalAlpha = (1 - ring) * (1 - ring) * 0.8 * power;
      ctx.lineWidth = 1 + 9 * (1 - ring);
      ctx.beginPath();
      ctx.arc(
        ball.x,
        ball.y,
        40 + (1 - (1 - ring) ** 2) * Math.hypot(this.w, this.h) * 0.62,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }
    // One soft flash. It never comes back.
    const flash = Math.exp(-t * 10) * 0.62 * power;
    if (flash > 0.01) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = flash;
      ctx.fillStyle = front();
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.globalAlpha = 1;
  }

  /** He runs only as far as you scroll, until the ground is gone. */
  private runner(): void {
    const { ctx, w, h, ball, near } = this;
    const pull = clamp((this.pull - 0.04) / 0.92);
    const tall = clamp(h * 0.09, 46, 78);
    const taken = smooth((pull - 0.36) / 0.24);
    if (taken > 0.97 || near < 0.3) return;
    const x = w * (0.03 + Math.min(pull, 0.36) * 0.74 + (near - 1) * 0.12);
    const y = this.rowAt(PATH, x) - 2;
    const moving = this.idle < 0.12;
    const a = taken * taken * 2;
    const dx = x - ball.x;
    const dy = y - tall * 0.5 - ball.y;
    const left = 1 - taken;
    const colour = front();
    ctx.globalAlpha = smooth((near - 0.3) / 0.3) * (1 - smooth((taken - 0.8) / 0.16));
    drawFigure(
      ctx,
      {
        x: ball.x + (dx * Math.cos(a) - dy * Math.sin(a)) * left,
        y: ball.y + (dx * Math.sin(a) + dy * Math.cos(a)) * left + tall * 0.5,
        tall: tall * mix(1, 0.3, taken),
        mood: taken > 0.01 ? "air" : moving ? "run" : "stand",
        phase: (x / tall) * 3.4,
        stood: 9,
        lean: 1,
        turn: taken * taken * 11,
      },
      colour,
      back()
    );
    ctx.globalAlpha = 1;
  }
}
