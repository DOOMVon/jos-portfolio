import { createLoop } from "../glyph/ticker";
import { MAX_DPR } from "../glyph/config";
import { picture, Strap } from "./strap";

/** A bank card, in millimetres. Everything else is measured against its width. */
const CARD_MM = 54;
/** From the upper edge of the card to where the hook carries it. */
const SLOT_MM = 4.95;
/** From there up to the strap, inside the crimp. */
const HOOK_MM = 36.6;
const STRAP_MM = 9.6;

const GRAVITY = 7200;
// Fixed step: the rope gains energy if this varies.
const STEP = 1 / 120;
const MAX_STEPS = 6;
const PASSES = 14;
const NODES = 9;
/** The hook, and the middle of the card, after the nodes of the strap. */
const SLOT = NODES;
const HEART = NODES + 1;
/** How easily each node gives way. The card is the heaviest thing here. */
const give = (i: number) => (i === 0 ? 0 : i === SLOT ? 0.24 : i === HEART ? 0.07 : 1);
const WALL = 6;
/** Frames without movement before it stops drawing. */
const STILL = 26;

export interface BadgeParts {
  /** Lies where the card comes to rest. */
  place: HTMLElement;
  body: HTMLElement;
  back: HTMLElement;
  hook: HTMLElement;
  gloss: HTMLElement;
  strap: { cloth: string; print: string; text: string };
}

interface Rig extends BadgeParts {
  tape: Strap;
  x: Float32Array;
  y: Float32Array;
  px: Float32Array;
  py: Float32Array;
  rest: Float32Array;
  w: number;
  h: number;
  unit: number;
  /** Where the slot hangs when all is quiet. */
  hx: number;
  hy: number;
  ax: number;
  ay: number;
  /** How far above its place the upper end still is, and how fast it falls. */
  drop: number;
  vdrop: number;
  /** Seconds until it starts to fall. */
  wait: number;
  yaw: number;
  vyaw: number;
  aim: number;
  before: number;
}

interface Grip {
  rig: Rig;
  /** Where on the card it is held: down from the slot, 0 to 1, and to the side. */
  down: number;
  side: number;
  x: number;
  y: number;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Cards on straps. They swing, turn, and knock into each other and the window. */
export class Badges {
  private ctx: CanvasRenderingContext2D | null;
  private rigs: Rig[];
  private loop = createLoop((_, dt) => this.frame(dt));
  private lag = 0;
  private quiet = 0;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private grip: Grip | null = null;
  private out = false;
  private seen = false;
  private dirty: [number, number, number, number] | null = null;

  constructor(
    private stage: HTMLElement,
    private canvas: HTMLCanvasElement,
    parts: BadgeParts[],
    /** Hangs still, for visitors who asked for less motion. */
    private still: boolean
  ) {
    this.ctx = canvas.getContext("2d");
    const row = () => new Float32Array(NODES + 2);
    this.rigs = parts.map((part) => ({
      ...part,
      tape: new Strap(),
      x: row(),
      y: row(),
      px: row(),
      py: row(),
      rest: row(),
      w: 1,
      h: 1,
      unit: 1,
      hx: 0,
      hy: 0,
      ax: 0,
      ay: 0,
      drop: 0,
      vdrop: 0,
      wait: 0,
      yaw: 0,
      vyaw: 0,
      aim: 0,
      before: 0,
    }));
  }

  /** Downloads the cloth. Called once, when the end of the page comes near. */
  async load(): Promise<void> {
    await Promise.all(
      this.rigs.map(async ({ tape, strap }) => {
        const [cloth, print] = await Promise.all([
          picture(strap.cloth),
          picture(strap.print),
        ]);
        tape.weave(cloth, print, strap.text);
      })
    ).catch(() => {
      // Without the cloth the cards still hang from their hooks.
    });
    this.wake();
  }

  destroy(): void {
    this.loop.sleep();
  }

  see(seen: boolean): void {
    this.seen = seen;
    if (seen) this.wake();
    else this.loop.sleep();
  }

  private wake(): void {
    this.quiet = 0;
    if (this.out && this.seen) this.loop.wake();
  }

  lay(): void {
    const { canvas, stage } = this;
    const box = stage.getBoundingClientRect();
    this.w = stage.clientWidth;
    this.h = stage.clientHeight;
    this.dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
    canvas.width = Math.round(this.w * this.dpr);
    canvas.height = Math.round(this.h * this.dpr);
    this.dirty = null;
    for (const rig of this.rigs) {
      const place = rig.place.getBoundingClientRect();
      const row = rig.place.parentElement?.getBoundingClientRect() ?? place;
      rig.w = place.width;
      rig.h = place.height;
      rig.unit = place.width / CARD_MM;
      rig.hx = place.left - box.left + place.width / 2;
      rig.hy = place.top - box.top + SLOT_MM * rig.unit;
      rig.ax = rig.hx;
      // Next to the words they hang from above the window, below them from the page.
      const from = row.top - box.top;
      rig.ay = from < window.innerHeight / 2 ? -60 : from;
      const long = HOOK_MM * rig.unit;
      const strap = Math.max(30, rig.hy - long - rig.ay);
      rig.rest.fill(strap / (NODES - 1));
      rig.rest[SLOT] = long;
      rig.rest[HEART] = rig.h * 0.46;
      this.hang(rig);
    }
    this.wake();
  }

  private hang(rig: Rig): void {
    let y = rig.ay;
    for (let i = 0; i <= HEART; i++) {
      if (i > 0) y += rig.rest[i];
      rig.x[i] = rig.px[i] = rig.ax;
      rig.y[i] = rig.py[i] = y;
    }
    rig.yaw = rig.vyaw = rig.aim = rig.before = 0;
    rig.drop = rig.vdrop = rig.wait = 0;
  }

  /** Eases out the last pixel, because only a straight card has sharp print. */
  private straighten(rig: Rig): void {
    const { x, y, px, py, rest } = rig;
    let down = rig.ay;
    for (let i = 1; i <= HEART; i++) {
      down += rest[i];
      const dx = (rig.ax - x[i]) * 0.2;
      const dy = (down - y[i]) * 0.2;
      x[i] += dx;
      px[i] += dx;
      y[i] += dy;
      py[i] += dy;
    }
  }

  /** They fall in from above, strap and all, and are caught `after` seconds. */
  drop(after: number): void {
    this.out = true;
    this.lag = 0;
    this.grip = null;
    this.rigs.forEach((rig, n) => {
      this.hang(rig);
      if (this.still) return;
      const { x, y, px, py } = rig;
      const side = n % 2 ? 0.4 : -1;
      const bottom = rig.hy + rig.h;
      rig.drop = -bottom * 1.05;
      rig.wait = Math.max(0, after + n * 0.09 - Math.sqrt((-2 * rig.drop) / GRAVITY));
      for (let i = 0; i <= HEART; i++) {
        const down = y[i] - rig.ay;
        x[i] += side * down * 0.13;
        y[i] += rig.drop;
        px[i] = x[i] - side * down * 0.0011;
        py[i] = y[i];
      }
      rig.vyaw = side * 7;
    });
    this.wake();
  }

  /** Back out of sight, for when the ball forms again. */
  lift(): void {
    this.out = false;
    this.grip = null;
    this.loop.sleep();
  }

  /** Thrown outwards by something that went off at a point on the stage. */
  blast(x: number, y: number, power: number): void {
    if (this.still || !this.out) return;
    for (const rig of this.rigs) {
      const dx = rig.x[HEART] - x;
      const dy = rig.y[HEART] - y;
      const far = Math.hypot(dx, dy) || 1;
      const push = ((2600 * power) / (1 + far / 700)) * STEP;
      for (const i of [SLOT, HEART]) {
        const share = i === HEART ? 1 : 0.55;
        rig.px[i] -= (dx / far) * push * share;
        rig.py[i] -= ((dy / far) * 0.7 - 0.55) * push * share;
      }
      rig.vyaw += (dx > 0 ? -1 : 1) * 13 * power;
    }
    this.wake();
  }

  /** Drawn towards the ball while it is charging. */
  tug(x: number, y: number, amount: number): void {
    if (this.still || !this.out) return;
    for (const rig of this.rigs) {
      const dx = x - rig.x[HEART];
      const dy = y - rig.y[HEART];
      const far = Math.hypot(dx, dy) || 1;
      const pull = (amount * 2.2) / (1 + far / 500);
      rig.px[HEART] -= (dx / far) * pull;
      rig.py[HEART] -= (dy / far) * pull * 0.5;
    }
    this.wake();
  }

  /** The light plays over a card as the pointer passes. */
  look(n: number, x: number | null): void {
    if (this.still) return;
    const rig = this.rigs[n];
    const box = this.stage.getBoundingClientRect();
    const middle = (rig.x[SLOT] + rig.x[HEART]) / 2 + box.left;
    rig.aim = x === null ? 0 : clamp((x - middle) / rig.w, -0.5, 0.5) * 0.42;
    this.wake();
  }

  grab(n: number, x: number, y: number): void {
    if (this.still) return;
    const rig = this.rigs[n];
    const box = this.stage.getBoundingClientRect();
    const gx = x - box.left - rig.x[SLOT];
    const gy = y - box.top - rig.y[SLOT];
    const long = rig.rest[HEART];
    const ux = (rig.x[HEART] - rig.x[SLOT]) / long;
    const uy = (rig.y[HEART] - rig.y[SLOT]) / long;
    this.grip = {
      rig,
      down: clamp((gx * ux + gy * uy) / long, 0, 1.9),
      side: gx * uy - gy * ux,
      x: x - box.left,
      y: y - box.top,
    };
    this.wake();
  }

  drag(x: number, y: number): void {
    if (!this.grip) return;
    const box = this.stage.getBoundingClientRect();
    this.grip.x = x - box.left;
    this.grip.y = y - box.top;
    this.wake();
  }

  letGo(): void {
    this.grip = null;
  }

  // ---------------------------------------------------------------- physics

  private simulate(): void {
    const fall = GRAVITY * STEP * STEP;
    for (const rig of this.rigs) {
      const { x, y, px, py } = rig;
      if (rig.wait > 0) {
        rig.wait -= STEP;
        continue;
      }
      if (rig.drop < 0) {
        rig.vdrop += GRAVITY * STEP;
        rig.drop = Math.min(0, rig.drop + rig.vdrop * STEP);
      }
      for (let i = 1; i <= HEART; i++) {
        const dx = x[i] - px[i];
        const dy = y[i] - py[i];
        // Cloth rubs on metal, which ends a small swing sooner than air does.
        const rub = Math.abs(dx) + Math.abs(dy) < 0.3 ? 0.985 : 1;
        const keep = (i >= SLOT ? 0.9955 : 0.986) * rub;
        const vx = dx * keep;
        const vy = dy * keep;
        px[i] = x[i];
        py[i] = y[i];
        x[i] += vx;
        y[i] += vy + fall;
      }
    }
    for (let pass = 0; pass < PASSES; pass++) {
      if (this.grip) this.hold(this.grip);
      for (const rig of this.rigs) {
        if (rig.wait <= 0) this.keepLengths(rig);
      }
      if (pass % 4 === 3) this.meet();
    }
    for (const rig of this.rigs) this.turn(rig);
  }

  private hold({ rig, down, side, x, y }: Grip): void {
    const long = rig.rest[HEART];
    const ux = (rig.x[HEART] - rig.x[SLOT]) / long;
    const uy = (rig.y[HEART] - rig.y[SLOT]) / long;
    // Where the held spot is, and where the hand wants it.
    const dx = x - (rig.x[SLOT] + ux * long * down + uy * side);
    const dy = y - (rig.y[SLOT] + uy * long * down - ux * side);
    const share = 0.5 / ((1 - down) ** 2 + down ** 2);
    rig.x[SLOT] += dx * (1 - down) * share;
    rig.y[SLOT] += dy * (1 - down) * share;
    rig.x[HEART] += dx * down * share;
    rig.y[HEART] += dy * down * share;
  }

  private keepLengths(rig: Rig): void {
    const { x, y, px, py, rest, ax } = rig;
    const ay = rig.ay + rig.drop;
    x[0] = ax;
    y[0] = ay;
    for (let i = 1; i <= HEART; i++) {
      const dx = x[i] - x[i - 1];
      const dy = y[i] - y[i - 1];
      const d = Math.hypot(dx, dy) || 0.0001;
      // A strap can go slack. The metal and the card cannot.
      if (i < SLOT && d <= rest[i]) continue;
      const a = give(i - 1);
      const b = give(i);
      const off = (d - rest[i]) / d / (a + b);
      x[i - 1] += dx * off * a;
      y[i - 1] += dy * off * a;
      x[i] -= dx * off * b;
      y[i] -= dy * off * b;
    }
    // Webbing hardly bends sideways, so it stays close to straight.
    for (let i = 1; i < SLOT - 1; i++) {
      x[i] += ((x[i - 1] + x[i + 1]) / 2 - x[i]) * 0.16;
      y[i] += ((y[i - 1] + y[i + 1]) / 2 - y[i]) * 0.16;
    }
    // Nothing gets further from the top than the strap is long.
    let reach = 0;
    for (let i = 1; i <= SLOT; i++) {
      reach += rest[i];
      const dx = x[i] - ax;
      const dy = y[i] - ay;
      const d = Math.hypot(dx, dy);
      if (d <= reach) continue;
      const nx = dx / d;
      const ny = dy / d;
      const over = d - reach;
      x[i] -= nx * over;
      y[i] -= ny * over;
      if (i !== SLOT) continue;
      // It arrives with a jolt and gives some of it back.
      const away = (x[i] - px[i]) * nx + (y[i] - py[i]) * ny;
      if (away > 1.2) {
        px[i] += nx * away * 1.16;
        py[i] += ny * away * 1.16;
      }
    }
  }

  /** The corners of a card, left to right, at the height of its middle. */
  private span(rig: Rig): [number, number, number] {
    const { x, y, w, h } = rig;
    const dx = x[HEART] - x[SLOT];
    const dy = y[HEART] - y[SLOT];
    const d = Math.hypot(dx, dy) || 1;
    const half = (Math.abs(dy / d) * w + Math.abs(dx / d) * h) / 2;
    return [x[HEART] - half, x[HEART] + half, (y[SLOT] + y[HEART]) / 2];
  }

  private meet(): void {
    const shift = (rig: Rig, by: number) => {
      const { x, px } = rig;
      const speed = x[HEART] - px[HEART];
      // Both positions move, or the correction itself would count as speed.
      for (const i of [SLOT, HEART]) {
        const share = i === HEART ? 1 : 0.6;
        x[i] += by * share;
        px[i] += by * share;
      }
      if (speed * by >= 0) return;
      px[HEART] = x[HEART] + speed * 0.3;
      px[SLOT] += (x[SLOT] - px[SLOT]) * 0.8;
      rig.vyaw += clamp(speed * 0.6, -5, 5);
    };
    for (const rig of this.rigs) {
      const [left, right] = this.span(rig);
      if (left < WALL) shift(rig, WALL - left);
      else if (right > this.w - WALL) shift(rig, this.w - WALL - right);
    }
    const [a, b] = this.rigs;
    if (!a || !b || a.drop < 0 || b.drop < 0) return;
    const [al, ar, ay] = this.span(a);
    const [bl, br, by] = this.span(b);
    if (Math.abs(ay - by) > (a.h + b.h) / 2) return;
    const overlap = al < bl ? ar - bl : br - al;
    if (overlap <= 0) return;
    const way = al < bl ? 1 : -1;
    shift(a, (-overlap / 2) * way);
    shift(b, (overlap / 2) * way);
  }

  private turn(rig: Rig): void {
    const speed = rig.x[HEART] - rig.px[HEART];
    const held = this.grip?.rig === rig ? this.grip : null;
    const lead = held
      ? clamp(held.side / rig.w, -0.5, 0.5) * clamp(speed * 0.05, -1, 1)
      : 0;
    rig.vyaw += (speed - rig.before) * 0.42;
    rig.before = speed;
    rig.vyaw += ((rig.aim + lead - rig.yaw) * 74 - rig.vyaw * 2.6) * STEP;
    rig.yaw = clamp(rig.yaw + rig.vyaw * STEP, -0.75, 0.75);
  }

  // ---------------------------------------------------------------- drawing

  private frame(dt: number): void {
    if (this.still) {
      this.draw();
      this.loop.sleep();
      return;
    }
    this.lag = Math.min(this.lag + dt, STEP * MAX_STEPS);
    while (this.lag >= STEP) {
      this.simulate();
      this.lag -= STEP;
    }
    this.draw();

    let most = this.grip || this.rigs.some(({ wait }) => wait > 0) ? 1 : 0;
    for (const { x, y, px, py, vyaw, yaw, aim } of this.rigs) {
      most = Math.max(
        most,
        Math.abs(x[HEART] - px[HEART]) + Math.abs(y[HEART] - py[HEART]),
        Math.abs(vyaw) * 0.6,
        Math.abs(yaw - aim) * 3
      );
    }
    this.quiet = most < 0.03 ? this.quiet + 1 : 0;
    if (this.quiet === 0) return;
    for (const rig of this.rigs) this.straighten(rig);
    if (this.quiet <= STILL) return;
    for (const rig of this.rigs) if (rig.aim === 0) this.hang(rig);
    this.draw();
    this.loop.sleep();
  }

  /** On a phone the straps begin in the middle of the page, so they fade in. */
  private fadeIn(ctx: CanvasRenderingContext2D, left: number, right: number): void {
    const from = this.rigs[0]?.ay ?? 0;
    if (from < 0) return;
    const veil = ctx.createLinearGradient(0, from, 0, from + this.rigs[0].h * 0.34);
    for (const [at, alpha] of [
      [0, 1],
      [0.25, 0.86],
      [0.5, 0.5],
      [0.75, 0.14],
      [1, 0],
    ]) {
      veil.addColorStop(at, `rgb(0 0 0 / ${alpha})`);
    }
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = veil;
    ctx.fillRect(left, 0, right - left, from + this.rigs[0].h * 0.34);
    ctx.globalCompositeOperation = "source-over";
  }

  private draw(): void {
    const { ctx, dpr } = this;
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.dirty) ctx.clearRect(...this.dirty);
    let left = Infinity;
    let right = -Infinity;
    let low = -Infinity;
    for (const rig of this.rigs) {
      const { x, y, unit, yaw, tape, w } = rig;
      const wide = STRAP_MM * unit;
      const line = { x, y, count: NODES };
      tape.draw(ctx, line, wide * 0.97, yaw * 0.7, wide * 0.72, 0.42);
      tape.draw(ctx, line, wide, yaw);
      for (let i = 0; i < NODES; i++) {
        left = Math.min(left, x[i] - wide * 2);
        right = Math.max(right, x[i] + wide * 2);
        low = Math.max(low, y[i] + wide);
      }

      const dx = x[SLOT] - rig.hx;
      const dy = y[SLOT] - rig.hy;
      const lean = Math.atan2(x[NODES - 1] - x[SLOT], y[SLOT] - y[NODES - 1]);
      const tilt = Math.atan2(x[SLOT] - x[HEART], y[HEART] - y[SLOT]);
      const move = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) perspective(1100px)`;
      // Flat layers with the same turn. Nested 3D makes browsers draw the text coarsely.
      const card = `${move} rotateZ(${tilt.toFixed(4)}rad) rotateY(${yaw.toFixed(4)}rad)`;
      rig.body.style.transform = card;
      rig.back.style.transform = `${card} translateZ(-2.2px)`;
      rig.hook.style.transform = `${move} rotateZ(${lean.toFixed(4)}rad) rotateY(${(yaw * 0.6).toFixed(4)}rad)`;
      // A mirror turns what it shows by twice its own angle.
      const slide = clamp(-(yaw * 2.1 + tilt * 0.7) * w, -w * 0.94, w * 0.94);
      rig.gloss.style.transform = `translate3d(${slide.toFixed(1)}px, 0, 0)`;
    }
    this.dirty = [left, -80, right - left, low + 80];
    this.fadeIn(ctx, left, right);
  }
}
