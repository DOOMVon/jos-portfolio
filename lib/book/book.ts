import { createLoop } from "../glyph/ticker";
import { pullAt, type Pull } from "./curl";
import { Leaf } from "./leaf";

/** Lengths of scrolling, in page turns. The same numbers are in globals.css. */
const LID = 0.7;
const FIRST = 1.2;
const REST_OF_IT = 2.4;

/** Share of each step where the page lies still, on either side. */
const STILL = 0.2;
const SETTLE_MS = 170;
const RELEASE_S = 0.42;

export type Side = "left" | "right";

export interface Parts {
  wrap: HTMLElement;
  stage: HTMLElement;
  book: HTMLElement;
  lid: HTMLElement;
  leaf: HTMLCanvasElement;
}

interface Hold {
  /** The leaf between this step and the next. */
  step: number;
  pull: Pull;
  how: "peek" | "drag" | "release";
  dx: number;
  dy: number;
  speed: number;
  /** Pixels the page moves for every pixel of a finger. */
  gain: number;
  from: Pull;
  turns: boolean;
  t: number;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInOut = (t: number) =>
  t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

/** The cover, the pages, and the hand that turns them. It follows the scroll. */
export class Book {
  private leaf: Leaf;
  private loop = createLoop((now, dt) => this.frame(now, dt));
  private pages: HTMLElement[] = [];
  private single = false;
  private lid = 0;
  private read = 0;
  private lastY = -1;
  private lastScroll = 0;
  private hold: Hold | null = null;
  private rested = -1;
  private shown = "";
  private inView = false;
  private fresh = true;

  /** The step that lies open and still, or -1. */
  onRest: (step: number) => void = () => {};
  /** The step in front, also while a page is turning. */
  onStep: (step: number) => void = () => {};

  constructor(
    private parts: Parts,
    private reduced: boolean
  ) {
    this.leaf = new Leaf(parts.leaf);
  }

  private get turns(): number {
    return (this.single ? this.pages.length : this.pages.length / 2) - 1;
  }

  setPages(pages: HTMLElement[], single: boolean): void {
    this.pages = pages;
    this.single = single;
    this.refresh();
  }

  /** After a change of size, or of what is on a page. */
  refresh(): void {
    this.leaf.lay();
    this.hold = null;
    this.shown = "";
    this.wake();
  }

  see(inView: boolean): void {
    this.inView = inView;
    if (inView) this.loop.wake();
    else {
      this.loop.sleep();
      this.rest(-1);
    }
  }

  wake(): void {
    if (this.inView) this.loop.wake();
  }

  destroy(): void {
    this.loop.sleep();
  }

  private get unit(): number {
    const { wrap, stage } = this.parts;
    return (wrap.offsetHeight - stage.clientHeight) / (this.turns + REST_OF_IT);
  }

  /** Scrolls to a step. The pages catch up by turning. */
  go(step: number): void {
    const to = clamp(step, 0, this.turns);
    const top = this.parts.wrap.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + (FIRST + to) * this.unit, behavior: "instant" });
    this.lastY = window.scrollY;
    this.lastScroll = 0;
    this.wake();
  }

  /** Where a point in the window lies on the page, from the top of the spine. */
  private at(x: number, y: number): [number, number] {
    const box = this.parts.book.getBoundingClientRect();
    return [x - box.left - (this.single ? 0 : box.width / 2), y - box.top];
  }

  private get size(): [number, number] {
    const { clientWidth: w, clientHeight: h } = this.parts.book;
    return [this.single ? w : w / 2, h];
  }

  /** Lifts a corner a little while the pointer is near it. */
  peek(side: Side | null, y = 0): void {
    if (this.hold && this.hold.how !== "peek") return;
    if (side === null) {
      if (this.hold) this.release(false);
      return;
    }
    if (this.hold || this.reduced) return;
    this.pick(side, y, "peek");
  }

  private pick(side: Side, y: number, how: "peek" | "drag"): boolean {
    if (this.rested < 0) return false;
    const step = side === "right" ? this.rested : this.rested - 1;
    if (step < 0 || step >= this.turns) return false;
    const [w, h] = this.size;
    const grip = this.at(0, y)[1] < h / 2 ? 0 : h;
    const pull = { x: side === "right" ? w : -w, y: grip, grip };
    this.hold = {
      step,
      pull,
      how,
      dx: 0,
      dy: 0,
      speed: 0,
      gain: 1,
      from: pull,
      turns: false,
      t: 0,
    };
    this.rest(-1);
    this.wake();
    return true;
  }

  /** Takes hold of a page. `gain` lets a finger turn it without crossing the screen. */
  grab(side: Side, x: number, y: number, gain = 1): boolean {
    if (this.reduced) return false;
    const { hold } = this;
    if (hold?.how === "peek") hold.how = "drag";
    else if (hold || !this.pick(side, y, "drag")) return false;
    const held = this.hold!;
    const [px, py] = this.at(x, y);
    held.gain = gain;
    held.dx = held.pull.x - px * gain;
    held.dy = held.pull.y - py;
    return true;
  }

  drag(x: number, y: number, dt: number): void {
    const { hold } = this;
    if (hold?.how !== "drag") return;
    const [w] = this.size;
    const [px, py] = this.at(x, y);
    const to = clamp(px * hold.gain + hold.dx, -w, w);
    hold.speed = mix(hold.speed, (to - hold.pull.x) / Math.max(dt, 0.004), 0.4);
    // Pulled straight, a page still leans a little towards the held corner.
    const lean = (1 - (to / w) ** 2) * w * 0.14 * (hold.pull.grip > 0 ? -1 : 1);
    hold.pull = { ...hold.pull, x: to, y: py + hold.dy + lean };
    this.wake();
  }

  /** Lets go, `still` seconds after the last movement. */
  drop(still: number): void {
    const { hold } = this;
    if (hold?.how !== "drag") return;
    const flick = still < 0.08 && Math.abs(hold.speed) > 500;
    this.release(flick ? hold.speed < 0 : hold.pull.x < 0);
  }

  private release(turns: boolean): void {
    const { hold } = this;
    if (!hold) return;
    hold.how = "release";
    hold.from = hold.pull;
    hold.t = 0;
    // A corner let go of on the left page falls back to the left.
    hold.turns = hold.dx === 0 && hold.pull.x < 0 ? true : turns;
    this.wake();
  }

  private rest(step: number): void {
    if (step === this.rested) return;
    this.rested = step;
    this.onRest(step);
  }

  private frame(now: number, dt: number): void {
    const { wrap } = this.parts;
    const unit = this.unit;
    if (unit <= 0 || this.pages.length === 0) return;
    if (Math.abs(window.scrollY - this.lastY) >= 2) {
      this.lastY = window.scrollY;
      if (!this.fresh) this.lastScroll = now;
    }
    const along = -wrap.getBoundingClientRect().top / unit;
    const end = this.turns + REST_OF_IT;
    const wanted =
      clamp(along / LID, 0, 1) * (1 - clamp((along - (end - LID)) / LID, 0, 1));
    const most = this.reduced || this.fresh ? 1 : dt * 2.6;
    this.lid += clamp(wanted - this.lid, -most, most);

    const settled = now - this.lastScroll > SETTLE_MS;
    let still = settled && this.lid === wanted;
    if (this.hold) {
      this.carry(dt);
      still = false;
    } else {
      const raw = clamp(along - FIRST, 0, this.turns);
      const whole = Math.floor(raw);
      const share = clamp((raw - whole - STILL) / (1 - STILL * 2), 0, 1);
      const goal = settled || this.reduced ? Math.round(raw) : whole + share;
      const gap = goal - this.read;
      if (this.reduced || this.fresh) this.read = Math.round(goal);
      else if (this.lid > 0.98) {
        const far = Math.max(1.9, Math.min(6.5, Math.abs(gap) * 2.6));
        this.read += clamp(gap * Math.min(1, dt * 9), -dt * far, dt * far);
        if (Math.abs(goal - this.read) < 0.004) this.read = goal;
      } else if (this.lid < 0.01) this.read = goal > this.turns / 2 ? this.turns : 0;
      if (this.read !== goal) still = false;
    }
    this.fresh = false;

    this.showLid();
    this.showPages(dt);
    const open = this.lid > 0.98 && !this.hold && Number.isInteger(this.read);
    this.rest(open && still ? this.read : -1);
    if (still) this.loop.sleep();
  }

  /** Moves a page that is in someone's hand, or that was just let go. */
  private carry(dt: number): void {
    const hold = this.hold!;
    const [w] = this.size;
    if (hold.how === "peek") {
      const side = hold.pull.x > 0 ? 1 : -1;
      const up = hold.pull.grip > 0 ? -1 : 1;
      const ease = Math.min(1, dt * 10);
      hold.pull = {
        ...hold.pull,
        x: mix(hold.pull.x, side * (w - 40), ease),
        y: mix(hold.pull.y, hold.pull.grip + up * 26, ease),
      };
      return;
    }
    if (hold.how !== "release") return;
    hold.t = Math.min(1, hold.t + dt / RELEASE_S);
    const e = 1 - Math.pow(1 - hold.t, 3);
    hold.pull = {
      ...hold.pull,
      x: mix(hold.from.x, hold.turns ? -w : w, e),
      y: mix(hold.from.y, hold.pull.grip, e),
    };
    if (hold.t < 1) return;
    this.hold = null;
    this.read = hold.step + (hold.turns ? 1 : 0);
    this.go(this.read);
  }

  private showLid(): void {
    const { book, lid } = this.parts;
    const open = easeInOut(this.lid);
    lid.style.transform = `rotateY(${-180 * open}deg)`;
    lid.style.zIndex = open > 0.5 ? "1" : "5";
    lid.style.opacity = this.single ? String(clamp((0.92 - open) / 0.4, 0, 1)) : "";
    book.style.transform = this.single ? "" : `translateX(${-25 * (1 - open)}%)`;
    book.dataset.cover = open < 0.02 ? "closed" : open < 0.5 ? "lifting" : "open";
    book.dataset.open = String(open > 0.98);
  }

  private showPages(dt: number): void {
    const { pages, single, hold } = this;
    const step = hold ? hold.step : Math.min(this.turns, Math.floor(this.read));
    const t = this.read - step;
    const turning = hold !== null || t > 0;
    const on = single
      ? [step + (turning ? 1 : 0)]
      : [step * 2, step * 2 + (turning ? 3 : 1)];

    if (turning) {
      const front = pages[single ? step : step * 2 + 1];
      this.leaf.take(front, single ? null : pages[step * 2 + 2]);
      this.leaf.draw(hold ? hold.pull : pullAt(t, ...this.size), dt);
    }
    const key = on.join();
    if (key !== this.shown) {
      this.shown = key;
      pages.forEach((page, i) => {
        page.dataset.on = String(on.includes(i));
      });
    }
    if (!turning) this.leaf.lay();
    this.onStep(hold ? step : Math.round(this.read));
  }
}
