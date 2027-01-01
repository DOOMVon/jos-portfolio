import { frontAtlas, goldAtlases, glyphForDepth, type GlyphAtlas } from "./atlas";
import { HORIZON } from "./config";
import { flake } from "../foil";
import { BASE_SIZE, isHot } from "./renderer";
import { createLoop } from "./ticker";
import { inSight } from "../media";
import { isDay, onLight } from "../theme";

/** Rows are drawn near to far. `ridge` keeps the highest point per column and hides what is behind it. */

interface Shock {
  x: number;
  y: number;
  strength: number;
  at: number;
}

const BIN = 4;
const TABLE = 256;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};

function mulberry32(a: number): () => number {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface HorizonOptions {
  getQuiet: () => HTMLElement[];
  reducedMotion: boolean;
}

/** Beyond this, e^-x is too small to see. */
const NEGLIGIBLE = 14;
/** How strong the light is while nobody is there. */
const WANDER = 0.55;

export class Horizon {
  private ctx: CanvasRenderingContext2D;
  private atlas: GlyphAtlas | null = null;
  private hot: GlyphAtlas[] = [];
  private lattice = new Float32Array(TABLE * TABLE);
  private ridge = new Float32Array(0);
  private quiet: { l: number; t: number; r: number; b: number }[] = [];

  private w = 0;
  private h = 0;
  private dpr = 1;
  private skyline = 0;
  private top = 0;

  private time = 0;
  private sinceDraw = 0;
  private pace = 1 / 60;
  private coarse = 1;
  private judgedAt = 0;
  private risen = 0;
  private rising = false;
  private visible = false;

  private aimX = 0;
  private aimY = 0;
  private handX = 0;
  private handY = 0;
  private hand = 0;
  private lastPointer = -Infinity;

  private pull = 0;
  private pullTarget = 0;
  private shocks: Shock[] = [];
  private taken = 0;
  private record: number[] | null = null;

  private resize: ResizeObserver;
  private io: IntersectionObserver;

  constructor(
    private canvas: HTMLCanvasElement,
    private opts: HorizonOptions,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable");
    this.ctx = ctx;

    const random = mulberry32(HORIZON.seed);
    for (let i = 0; i < this.lattice.length; i++) this.lattice[i] = random();

    this.resize = new ResizeObserver(() => this.measure());
    this.resize.observe(canvas);
    // Merely touching the edge of the window counts as intersecting, so ask for a pixel more.
    this.io = new IntersectionObserver(
      (entries) => {
        this.visible = inSight(entries);
        this.refresh();
      },
      { rootMargin: "-1px" }
    );
    this.io.observe(canvas);
  }

  destroy(): void {
    this.dimmer();
    this.loop.sleep();
    this.resize.disconnect();
    this.io.disconnect();
  }

  rise(): void {
    this.rising = true;
    if (this.opts.reducedMotion) this.risen = 1;
    this.measure();
    this.refresh();
  }

  pointer(clientX: number, clientY: number): void {
    if (!this.visible) return;
    const box = this.canvas.getBoundingClientRect();
    this.aimX = clientX - box.left;
    this.aimY = clientY - box.top;
    this.lastPointer = this.time;
  }

  gather(amount: number): void {
    this.pullTarget = clamp01(amount);
    this.top = this.canvas.getBoundingClientRect().top;
  }

  /** Lets go of a share of the land, for something else to be built from. */
  release(share: number): void {
    this.taken = clamp01(share);
  }

  /** Where every character of the land stands, inside its own canvas. */
  harvest(): { x: Float32Array; y: Float32Array; count: number } {
    this.record = [];
    this.draw();
    const flat = this.record;
    this.record = null;
    const count = flat.length / 2;
    return {
      x: Float32Array.from({ length: count }, (_, i) => flat[i * 2]),
      y: Float32Array.from({ length: count }, (_, i) => flat[i * 2 + 1]),
      count,
    };
  }

  shock(clientX: number, clientY: number, strength: number): void {
    if (this.opts.reducedMotion) return;
    const box = this.canvas.getBoundingClientRect();
    this.pullTarget = 0;
    this.shocks.push({
      x: clientX - box.left,
      y: Math.max(this.skyline + 24, clientY - box.top),
      strength,
      at: this.time,
    });
    if (this.shocks.length > 4) this.shocks.shift();
  }

  floor(seed: number): number {
    return (
      this.top + this.skyline + (this.h - this.skyline) * (0.16 + seed * 0.7)
    );
  }

  private refresh(): void {
    if (this.opts.reducedMotion) {
      if (this.rising) this.draw();
      return;
    }
    if (this.visible && this.rising) this.loop.wake();
    else this.loop.sleep();
  }

  private measure(): void {
    const { canvas } = this;
    this.w = canvas.clientWidth;
    this.h = canvas.clientHeight;
    if (!this.w || !this.h) return;

    this.dpr = Math.min(HORIZON.maxDpr, window.devicePixelRatio || 1);
    canvas.width = Math.floor(this.w * this.dpr);
    canvas.height = Math.floor(this.h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ridge = new Float32Array(Math.ceil(this.w / BIN) + 2);

    this.atlas = frontAtlas(this.dpr);
    this.hot = goldAtlases(this.dpr);

    const box = canvas.getBoundingClientRect();
    this.quiet = this.opts
      .getQuiet()
      .map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getBoundingClientRect();
      })
      .filter((r) => r.width > 0)
      .map((r) => ({
        l: r.left - box.left,
        t: r.top - box.top,
        r: r.right - box.left,
        b: r.bottom - box.top,
      }));

    const under = this.quiet.reduce((max, q) => Math.max(max, q.b), 0);
    this.skyline = Math.min(
      this.h * 0.8,
      Math.max(this.h * 0.62, under + this.h * 0.03),
    );

    if (this.lastPointer === -Infinity) {
      this.handX = this.aimX = this.w * 0.7;
      this.handY = this.aimY = this.h * 0.85;
    }
    if (this.rising) this.draw();
  }

  private noise(x: number, y: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = smooth(x - xi);
    const fy = smooth(y - yi);
    const m = TABLE - 1;
    const a = (yi & m) * TABLE;
    const b = ((yi + 1) & m) * TABLE;
    const L = this.lattice;
    const p = L[a + (xi & m)];
    const q = L[a + ((xi + 1) & m)];
    const r = L[b + (xi & m)];
    const s = L[b + ((xi + 1) & m)];
    return p + (q - p) * fx + (r + (s - r) * fx - (p + (q - p) * fx)) * fy;
  }

  private height(x: number, z: number): number {
    const broad = 1 - Math.abs(this.noise(x * 0.85, z * 0.62) * 2 - 1);
    const fine = this.noise(x * 2.7 + 31, z * 1.9 + 17);
    return broad * broad * 0.8 + fine * 0.2;
  }

  private quietAt(x: number, y: number): number {
    let keep = 1;
    for (const q of this.quiet) {
      const dx = Math.max(q.l - x, 0, x - q.r);
      const dy = Math.max(q.t - y, 0, y - q.b);
      if (dx > 48 || dy > 28) continue;
      keep = Math.min(keep, Math.max(dx / 48, dy / 28));
    }
    return HORIZON.behindText + (1 - HORIZON.behindText) * smooth(keep);
  }

  private tick = (_now: number, dt: number): void => {
    this.time += dt;
    this.sinceDraw += dt;

    // Slow device: draw fewer columns.
    this.pace += (dt - this.pace) * 0.12;
    if (
      this.pace > 1 / 38 &&
      this.coarse < HORIZON.maxCoarse &&
      this.time - this.judgedAt > 0.3
    ) {
      this.coarse = Math.min(HORIZON.maxCoarse, this.coarse * 1.22);
      this.judgedAt = this.time;
    }

    if (this.sinceDraw < HORIZON.frame) return;
    const step = this.sinceDraw;
    this.sinceDraw = 0;

    this.risen = Math.min(1, this.risen + step / HORIZON.riseTime);
    this.pull += (this.pullTarget - this.pull) * Math.min(1, step * 5);
    this.shocks = this.shocks.filter((s) => this.time - s.at < 2.6);

    const idle = this.time - this.lastPointer > HORIZON.idleAfter;
    if (idle) {
      this.aimX = this.w * (0.5 + 0.36 * Math.sin(this.time * 0.21 + 0.9));
      this.aimY = this.skyline + (this.h - this.skyline) * 0.42;
    }
    const follow = Math.min(1, step * (idle ? 1.2 : 5));
    this.handX += (this.aimX - this.handX) * follow;
    this.handY += (this.aimY - this.handY) * follow;
    this.hand += ((idle ? WANDER : 1) - this.hand) * Math.min(1, step * 2);

    this.draw();
  };

  private loop = createLoop(this.tick);
  private dimmer = onLight(() => {
    if (this.rising) this.draw();
  });

  private draw(): void {
    const { ctx, atlas, hot, w, h, ridge, skyline } = this;
    if (!atlas || !w) return;
    ctx.clearRect(0, 0, w, h);
    ridge.fill(h + 40);

    const screen = w < 640 ? "mobile" : "desktop";
    const rows = HORIZON.rows[screen];
    const ratio = HORIZON.rowRatio[screen];
    const depth = h - skyline;
    const travel = this.time * HORIZON.drift;
    const whole = Math.floor(travel);
    const part = travel - whole;
    const cx = w / 2;
    const handY = Math.max(skyline + depth * 0.12, this.handY);
    const flat = 1 - this.pull * 0.7;
    const weight = isDay() ? 0.8 : 1;
    // The light that wanders on its own stays white. Only a real hand warms the land.
    const present = clamp01((this.hand - WANDER) / (1 - WANDER));

    for (let i = 0; i < rows; i++) {
      const z = Math.pow(ratio, i + 1 - part);
      const near = 1 / z;
      const id = i + whole;
      const ground = skyline + depth * 1.16 * (near - 1 / HORIZON.farZ);
      if (ground > h + 60) continue;

      const gap =
        Math.max(HORIZON.gap.far, HORIZON.gap.near * Math.pow(near, 0.62)) *
        this.coarse;
      const size = BASE_SIZE * (0.2 + 0.26 * near) * Math.sqrt(this.coarse);
      const half = size / 2;
      const nudge = 0.14;
      const cols = Math.ceil(w / gap / 2) + 1;
      const far = smooth((rows - i - 1 + part) / 14);
      const relief = h * HORIZON.relief * (0.86 - 0.52 * near) * flat;

      const spread = (HORIZON.span[screen] * Math.pow(z, 0.8)) / w;
      const wz = id * 0.085;
      const dy = (ground - handY) / (HORIZON.reach * 0.62);

      for (let c = -cols; c <= cols; c++) {
        const x = cx + c * gap;
        if (x < -gap || x > w + gap) continue;

        const grown = smooth(this.risen * 1.9 - (x / w) * 0.9);
        if (grown <= 0) continue;

        const wx = (x - cx) * spread;
        const hill = this.height(wx + 40, wz);
        const side = (x - cx) / cx;
        const range =
          side < 0
            ? 0.4 + 0.5 * side * side
            : 0.4 + 1.05 * side * Math.sqrt(side);
        let lift = hill * relief * range;
        let light = 0.13 + hill * 0.26;
        let heat = 0;

        const dx = (x - this.handX) / HORIZON.reach;
        const away = dx * dx + dy * dy;
        if (away < NEGLIGIBLE) {
          const touch = Math.exp(-away) * this.hand;
          lift += touch * h * HORIZON.touchLift * flat;
          light += touch * 0.4;
          heat = (touch - 0.12) * 1.9 * present;
        }

        if (this.pull > 0.01) {
          lift -= Math.exp(-dx * dx * 0.4) * this.pull * depth * 0.1;
          light += Math.exp(-dx * dx * 0.7) * this.pull * 0.22;
        }

        for (const s of this.shocks) {
          const age = this.time - s.at;
          const ex = x - s.x;
          const ey = (ground - s.y) * 2.4;
          const off =
            (Math.sqrt(ex * ex + ey * ey) - age * HORIZON.shockSpeed) / 95;
          if (off * off > NEGLIGIBLE) continue;
          const wave = Math.exp(-off * off) * s.strength * Math.exp(-age * 0.9);
          lift += wave * h * HORIZON.shockLift;
          light += wave * 0.75;
          heat = Math.max(heat, wave * 2.2);
        }

        const y = ground - lift * grown;

        const from = Math.max(0, Math.floor((x - gap / 2) / BIN));
        const to = Math.min(ridge.length - 1, Math.floor((x + gap / 2) / BIN));
        const mid = Math.min(
          ridge.length - 1,
          Math.max(0, Math.round(x / BIN)),
        );
        const top = ridge[mid];
        if (y > top - 2) continue;
        const slope = (hill - this.height(wx + 40 - nudge, wz)) * 5.5;
        light += Math.max(-0.16, Math.min(0.5, slope)) * 0.95;
        if (i > 0) light += smooth((top - y - 7) / 22) * 0.26;
        for (let b = from; b <= to; b++) if (y < ridge[b]) ridge[b] = y;

        const foot = smooth((h - y) / (depth * 0.34));
        const alpha =
          clamp01(light) *
          far *
          foot *
          grown *
          this.quietAt(x, y) *
          HORIZON.strength;
        if (alpha < 0.045) continue;

        const seed =
          this.lattice[((id & 255) * TABLE + ((c + 512) & 255)) & 65535];
        if (seed < this.taken) continue;
        this.record?.push(x, y);
        const g = glyphForDepth(atlas, clamp01(light * 0.95), seed, 0.16);
        ctx.globalAlpha = alpha ** weight;
        const tone = isHot(heat, seed) ? flake(seed, x + this.handX * 0.6, y * 2) : -1;
        const { canvas } = hot[tone] ?? atlas;
        ctx.drawImage(
          canvas,
          (g % atlas.cols) * atlas.cell,
          ((g / atlas.cols) | 0) * atlas.cell,
          atlas.cell,
          atlas.cell,
          x - half,
          y - half,
          size,
          size,
        );
      }
    }
    ctx.globalAlpha = 1;
  }
}
