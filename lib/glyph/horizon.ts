import { getAtlas, glyphForDepth, type GlyphAtlas } from "./atlas";
import { HORIZON } from "./config";
import { BASE_SIZE } from "./renderer";
import { createLoop } from "./ticker";

/*
  The landscape under the quote.

  A heightfield seen in perspective, drawn as rows of characters from near to far. Each
  column remembers the highest point drawn so far, so a hill hides what is behind it
  without any depth sorting. It is made of the same atlas as the intro, on purpose: the
  characters that built the wordmark look as if they settled here.
*/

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

/** Small seeded generator: same seed, same land. */
function mulberry32(a: number): () => number {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface HorizonOptions {
  /** Text the land must stay quiet behind. */
  getQuiet: () => HTMLElement[];
  reducedMotion: boolean;
}

export class Horizon {
  private ctx: CanvasRenderingContext2D;
  private atlas: GlyphAtlas | null = null;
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
    this.io = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.refresh();
    });
    this.io.observe(canvas);
  }

  destroy(): void {
    this.loop.sleep();
    this.resize.disconnect();
    this.io.disconnect();
  }

  /** Unfold from a flat line. Called as the intro hands over to the landing. */
  rise(): void {
    this.rising = true;
    if (this.opts.reducedMotion) this.risen = 1;
    this.measure();
    this.refresh();
  }

  pointer(clientX: number, clientY: number): void {
    const box = this.canvas.getBoundingClientRect();
    this.aimX = clientX - box.left;
    this.aimY = clientY - box.top;
    this.lastPointer = this.time;
  }

  /** 0 is rest, 1 is a full charge: the land sinks towards whatever is being held. */
  gather(amount: number): void {
    this.pullTarget = clamp01(amount);
    this.top = this.canvas.getBoundingClientRect().top;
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

  /** Where falling characters come to rest, in viewport coordinates. Called per particle. */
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

    const root = getComputedStyle(document.documentElement);
    this.atlas = getAtlas(
      root.getPropertyValue("--font-utility").trim() || "monospace",
      root.getPropertyValue("--fg").trim() || "#f5f5f0",
      this.dpr,
    );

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

    // The skyline sits just under the quote, wherever this screen puts it.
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

  /** Two octaves, folded, so hills have a crest instead of a dome. */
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

    // Too slow for this device? Thin the land out until it is not.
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

    // Left alone, one hill wanders by itself, so touch screens see the idea too.
    const idle = this.time - this.lastPointer > HORIZON.idleAfter;
    if (idle) {
      this.aimX = this.w * (0.5 + 0.36 * Math.sin(this.time * 0.21 + 0.9));
      this.aimY = this.skyline + (this.h - this.skyline) * 0.42;
    }
    const follow = Math.min(1, step * (idle ? 1.2 : 5));
    this.handX += (this.aimX - this.handX) * follow;
    this.handY += (this.aimY - this.handY) * follow;
    this.hand += ((idle ? 0.55 : 1) - this.hand) * Math.min(1, step * 2);

    this.draw();
  };

  private loop = createLoop(this.tick);

  private draw(): void {
    const { ctx, atlas, w, h, ridge, skyline } = this;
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
      // Rows arrive out of the distance and leave under the fold; neither end may pop.
      const far = smooth((rows - i - 1 + part) / 14);
      // A plain up front, the range behind it. The other way round the hills hide the land.
      const relief = h * HORIZON.relief * (0.86 - 0.52 * near) * flat;

      for (let c = -cols; c <= cols; c++) {
        const x = cx + c * gap;
        if (x < -gap || x > w + gap) continue;

        // The land unfolds left to right, the way the intro's loading block fills.
        const grown = smooth(this.risen * 1.9 - (x / w) * 0.9);
        if (grown <= 0) continue;

        const wx = ((x - cx) / w) * HORIZON.span[screen] * Math.pow(z, 0.8);
        const wz = id * 0.085;
        const hill = this.height(wx + 40, wz);
        // The quote leaves the right side open, so that is where the range climbs.
        const side = (x - cx) / cx;
        const range =
          side < 0 ? 0.4 + 0.5 * side * side : 0.4 + 1.05 * Math.pow(side, 1.5);
        let lift = hill * relief * range;
        // Lit from the left: slopes facing it are dense and bright, the far sides thin out.
        const slope = (hill - this.height(wx + 40 - nudge, wz)) * 5.5;
        let light =
          0.13 + hill * 0.26 + Math.max(-0.16, Math.min(0.5, slope)) * 0.95;

        const dx = (x - this.handX) / HORIZON.reach;
        const dy = (ground - handY) / (HORIZON.reach * 0.62);
        const touch = Math.exp(-(dx * dx + dy * dy)) * this.hand;
        lift += touch * h * HORIZON.touchLift * flat;
        light += touch * 0.4;

        // While something is held, the ground under it is drawn down.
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
          const wave = Math.exp(-off * off) * s.strength * Math.exp(-age * 0.9);
          lift += wave * h * HORIZON.shockLift;
          light += wave * 0.75;
        }

        const y = ground - lift * grown;

        // Hidden behind something nearer?
        const from = Math.max(0, Math.floor((x - gap / 2) / BIN));
        const to = Math.min(ridge.length - 1, Math.floor((x + gap / 2) / BIN));
        const mid = Math.min(
          ridge.length - 1,
          Math.max(0, Math.round(x / BIN)),
        );
        const top = ridge[mid];
        if (y > top - 2) continue;
        // A long step up means this is the crest of a hill against what is behind it.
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
        const g = glyphForDepth(atlas, clamp01(light * 0.95), seed, 0.16);
        ctx.globalAlpha = alpha;
        ctx.drawImage(
          atlas.canvas,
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
