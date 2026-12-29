import { getAtlas, textGlyph, type GlyphAtlas } from "./atlas";
import { MAX_DPR, PORTRAIT } from "./config";
import { smoothFalloff } from "./integrator";
import { BASE_SIZE } from "./renderer";
import { createLoop } from "./ticker";
import { ink, mono, paper } from "../theme";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where the portrait is right now, in viewport pixels. */
export interface Pose {
  /** The whole 3:4 picture. */
  frame: Box;
  /** The card it is held in, or null while it stands on its own. */
  card: Box | null;
  /** How much the cut edges of the picture melt into the page. */
  melt: number;
  /** 0 while it is still part of the land, 1 once it is a face. */
  formed: number;
  /** Viewport y of the top of the land. */
  land: number;
  shown: number;
}

interface Source {
  data: Uint8ClampedArray;
  w: number;
  h: number;
}

interface Points {
  x: Float32Array;
  y: Float32Array;
  count: number;
}

const DRAW = 1 / 31;

function blocks(source: Source, cols: number): { rows: number; cells: number[] } {
  const rows = Math.round((cols * source.h) / source.w);
  const cells: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor((c * source.w) / cols);
      const x1 = Math.max(x0 + 1, Math.floor(((c + 1) * source.w) / cols));
      const y0 = Math.floor((r * source.h) / rows);
      const y1 = Math.max(y0 + 1, Math.floor(((r + 1) * source.h) / rows));
      let tone = 0;
      let nx = 0;
      let ny = 0;
      let n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * source.w + x) * 4;
          if (source.data[i + 1] < 8) continue;
          tone += source.data[i];
          nx += source.data[i + 1];
          ny += source.data[i + 2];
          n++;
        }
      }
      if (n * 2 < (x1 - x0) * (y1 - y0)) continue;
      cells.push(r, c, tone / n / 255, (nx / n - 128) / 127, (ny / n - 128) / 127);
    }
  }
  return { rows, cells };
}

const depth = (nx: number, ny: number) => Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));

/** Brightness of one point of the face for a lamp at (lx, ly) in front of it. */
function shade(
  tone: number,
  nx: number,
  ny: number,
  nz: number,
  u: number,
  v: number,
  lx: number,
  ly: number,
  shape: number,
  melt: number
): number {
  const { ambient, gain, lamp } = PORTRAIT;
  const ax = lx - u;
  const ay = (ly - v) * shape;
  const far = Math.sqrt(ax * ax + ay * ay + lamp.height * lamp.height);
  const d = Math.max(0, (nx * ax + ny * ay + nz * lamp.height) / far);
  let light =
    (tone * (ambient + d * (1.35 - ambient)) + (0.05 + 0.2 * d * d) * (1 - tone)) *
    gain;
  const edge = Math.min((1 - v) / 0.16, Math.min(u, 1 - u) / 0.2);
  if (edge < 1) light *= 1 - melt * (1 - edge);
  return light > 1 ? 1 : light;
}

/** A face made of text, lit from wherever the pointer is. */
export class Portrait {
  private ctx: CanvasRenderingContext2D;
  private atlas: GlyphAtlas | null = null;
  private source: Source | null = null;

  private w = 0;
  private h = 0;
  private dpr = 1;

  private cols = 0;
  private rows = 0;
  private count = 0;
  private index = new Uint16Array(0);
  private u = new Float32Array(0);
  private v = new Float32Array(0);
  private tone = new Float32Array(0);
  private nx = new Float32Array(0);
  private ny = new Float32Array(0);
  private nz = new Float32Array(0);
  private seed = new Float32Array(0);
  private fromX = new Float32Array(0);
  private fromY = new Float32Array(0);
  private offX = new Float32Array(0);
  private offY = new Float32Array(0);
  private velX = new Float32Array(0);
  private velY = new Float32Array(0);
  private glyph = new Uint16Array(0);
  private next = new Uint16Array(0);

  private queue: number[] = [];
  /** How present each letter is, so the light beneath leaves and returns with it. */
  private hold = new Float32Array(0);
  /** The face at full detail, and the letter each of its points sits under. */
  private points = 0;
  private pixel = new Uint16Array(0);
  private above = new Uint16Array(0);
  private relief = new Float32Array(0);
  /** The light on the face, a pixel per point: on the letters and, softer, beneath them. */
  private glow = new Bitmap();
  private under = new Bitmap();
  /** Every letter in its place at full strength, stamped again only when the text or size changes. */
  private ink = new Sheet();
  private lit = new Sheet();
  private inkWidth = 0;

  private words = "";
  private wordsAt = -Infinity;
  private pose: Pose | null = null;
  private formed = 0;
  private shown = 0;
  private loose = false;
  private time = 0;
  private sinceDraw = 1;
  /** Late frames so far. A device that cannot keep up gets a still light. */
  private slow = 0;
  private dirty = true;

  private aimX: number = PORTRAIT.lamp.x;
  private aimY: number = PORTRAIT.lamp.y;
  private lampX: number = PORTRAIT.lamp.x;
  private lampY: number = PORTRAIT.lamp.y;
  private touchedAt = -Infinity;
  private handX = 0;
  private handY = 0;
  private handAt = 0;
  /** How open the letters are around the hand. Moving opens them, resting lets them close. */
  private stir = 0;
  /** The opening in the photo: how far open, and the points that make up its trail. */
  private pane = 0;
  private paneOpen = false;
  private trail: Array<{ x: number; y: number }> = [];
  private hatch = new Bitmap();

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable");
    this.ctx = ctx;
  }

  async load(url: string): Promise<void> {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(image, 0, 0);
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    this.source = { data, w: width, h: height };
    const { cells } = blocks(this.source, width);
    this.points = cells.length / 5;
    // Browsers that hide canvas pixels hand back noise or white instead of a face.
    if (this.points > width * height * 0.9) throw new Error("Unreadable pixels");
    this.glow.resize(width, height);
    this.under.resize(width, height);
    this.pixel = new Uint16Array(this.points);
    this.above = new Uint16Array(this.points);
    this.relief = new Float32Array(this.points * 4);
    for (let i = 0; i < this.points; i++) {
      const nx = cells[i * 5 + 3];
      const ny = cells[i * 5 + 4];
      this.pixel[i] = cells[i * 5] * width + cells[i * 5 + 1];
      this.relief[i * 4] = cells[i * 5 + 2];
      this.relief[i * 4 + 1] = nx;
      this.relief[i * 4 + 2] = ny;
      this.relief[i * 4 + 3] = depth(nx, ny);
    }
    this.resize();
  }

  destroy(): void {
    this.loop.sleep();
    this.source = null;
  }

  resize(): void {
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
    this.canvas.width = Math.floor(this.w * this.dpr);
    this.canvas.height = Math.floor(this.h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.atlas = getAtlas(mono(), paper(), this.dpr);
    this.inkWidth = 0;
    this.wake();
  }

  /** Lays the text over the face again with letters about the same size at any width. */
  fit(width: number): void {
    if (!this.source) return;
    const cols = Math.max(
      PORTRAIT.minCols,
      Math.min(PORTRAIT.maxCols, Math.round(width / PORTRAIT.cell))
    );
    if (cols === this.cols) return;

    const { rows, cells } = blocks(this.source, cols);
    const n = cells.length / 5;
    this.cols = cols;
    this.rows = rows;
    this.count = n;
    this.index = new Uint16Array(n);
    this.glyph = new Uint16Array(n);
    this.next = new Uint16Array(n);
    for (const key of FIELDS) this[key] = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const row = cells[i * 5];
      const col = cells[i * 5 + 1];
      const nx = cells[i * 5 + 3];
      const ny = cells[i * 5 + 4];
      this.index[i] = row * cols + col;
      this.u[i] = (col + 0.5) / cols;
      this.v[i] = (row + 0.5) / rows;
      this.tone[i] = cells[i * 5 + 2];
      this.nx[i] = nx;
      this.ny[i] = ny;
      this.nz[i] = depth(nx, ny);
      this.seed[i] = Math.random();
    }
    this.hold = new Float32Array(cols * rows);
    this.hatch.resize(cols, rows);
    const { w, h } = this.source;
    for (let i = 0; i < this.points; i++) {
      const x = this.pixel[i] % w;
      const y = (this.pixel[i] / w) | 0;
      this.above[i] =
        Math.floor(((y + 0.5) * rows) / h) * cols + Math.floor(((x + 0.5) * cols) / w);
    }
    this.loose = false;
    this.scatterStarts(null);
    this.write(this.words, false);
  }

  /** Rewrites the face with other words, top to bottom. */
  write(words: string, animate = true): void {
    if (animate && words === this.words) return;
    this.words = words;
    if (!this.atlas || !words) return;
    if (animate) this.glyph.set(this.next);
    for (let i = 0; i < this.count; i++) {
      this.next[i] = textGlyph(this.atlas, words[i % words.length]);
    }
    if (animate) this.wordsAt = this.time;
    else this.glyph.set(this.next);
    this.inkWidth = 0;
    this.wake();
  }

  /** Characters set off from these points, or rain in from above if there are none. */
  scatterStarts(points: Points | null): void {
    for (let i = 0; i < this.count; i++) {
      const k = points?.count ? Math.floor(Math.random() * points.count) : -1;
      this.fromX[i] = k < 0 ? Math.random() * this.w : points!.x[k];
      this.fromY[i] = k < 0 ? this.h * (0.6 + Math.random() * 0.4) : points!.y[k];
    }
  }

  place(pose: Pose): void {
    this.pose = pose;
    this.wake();
  }

  /** The hand carries the light and parts the letters as it moves. A fast sweep throws them. */
  hand(x: number, y: number, at: number): void {
    const frame = this.pose?.frame;
    if (!frame) return;
    this.aimX = Math.max(-0.5, Math.min(1.5, (x - frame.x) / frame.w));
    this.aimY = Math.max(-0.4, Math.min(1.3, (y - frame.y) / frame.h));
    this.touchedAt = this.time;

    const dt = (at - this.handAt) / 1000;
    const vx = dt > 0 && dt < 0.1 ? (x - this.handX) / dt : 0;
    const vy = dt > 0 && dt < 0.1 ? (y - this.handY) / dt : 0;
    this.handX = x;
    this.handY = y;
    this.handAt = at;
    const speed = Math.hypot(vx, vy);
    const margin = frame.w * PORTRAIT.part.reach;
    const over =
      x > frame.x - margin &&
      x < frame.x + frame.w + margin &&
      y > frame.y - margin &&
      y < frame.y + frame.h + margin;
    if (over && speed > 0 && this.formed === 1) {
      this.stir = Math.max(this.stir, Math.min(1, 0.45 + speed / 1100));
      this.loose = true;
    }
    if (speed > PORTRAIT.sweep) this.push(x, y, vx * 0.45, vy * 0.45, 60);
    this.wake();
  }

  /** Opens the photo under the pointer, or closes it when the pointer is not on the card. */
  look(x: number, y: number): void {
    const card = this.pose?.card;
    const on =
      !!card && x > card.x && x < card.x + card.w && y > card.y && y < card.y + card.h;
    if (!on && !this.paneOpen) return;
    if (on) {
      if (this.pane === 0) this.trail = PORTRAIT.pane.follow.map(() => ({ x, y }));
      const { frame } = this.pose!;
      this.handX = x;
      this.handY = y;
      this.aimX = (x - frame.x) / frame.w;
      this.aimY = (y - frame.y) / frame.h - 0.25;
      this.touchedAt = this.time;
    }
    this.paneOpen = on;
    this.wake();
  }

  burst(x: number, y: number): void {
    this.push(x, y, 0, 0, 620);
    this.wake();
  }

  private push(x: number, y: number, vx: number, vy: number, out: number): void {
    const frame = this.pose?.frame;
    if (!frame || this.formed < 0.98) return;
    const reach = frame.w * PORTRAIT.reach;
    for (let i = 0; i < this.count; i++) {
      const dx = frame.x + this.u[i] * frame.w + this.offX[i] - x;
      const dy = frame.y + this.v[i] * frame.h + this.offY[i] - y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const force = smoothFalloff(d, reach) * (0.5 + this.seed[i]);
      if (force === 0) continue;
      this.velX[i] += (vx + (dx / d) * out) * force;
      this.velY[i] += (vy + (dy / d) * out) * force;
    }
    this.loose = true;
  }

  private wake(): void {
    this.dirty = true;
    if (!this.source || !this.pose) return;
    this.loop.wake();
  }

  private settle(dt: number): void {
    const { k, c } = PORTRAIT.heal;
    const frame = this.pose?.frame;
    if (!frame) return;
    this.stir *= Math.exp(-dt * PORTRAIT.part.close);
    if (this.stir < 0.02) this.stir = 0;
    const reach = frame.w * PORTRAIT.part.reach;
    const spread = frame.w * PORTRAIT.part.spread * this.stir;
    let most = 0;
    for (let i = 0; i < this.count; i++) {
      let toX = 0;
      let toY = 0;
      if (spread > 0) {
        const dx = frame.x + this.u[i] * frame.w - this.handX;
        const dy = frame.y + this.v[i] * frame.h - this.handY;
        if (Math.abs(dx) < reach && Math.abs(dy) < reach) {
          const d = Math.sqrt(dx * dx + dy * dy) || 1;
          const far =
            (smoothFalloff(d, reach) * spread * (0.7 + 0.6 * this.seed[i])) / d;
          toX = dx * far;
          toY = dy * far;
        }
      }
      this.velX[i] += ((toX - this.offX[i]) * k - this.velX[i] * c) * dt;
      this.velY[i] += ((toY - this.offY[i]) * k - this.velY[i] * c) * dt;
      this.offX[i] += this.velX[i] * dt;
      this.offY[i] += this.velY[i] * dt;
      most = Math.max(most, Math.abs(this.offX[i]) + Math.abs(this.offY[i]));
    }
    if (most < 0.4 && this.stir === 0) {
      this.loose = false;
      this.offX.fill(0);
      this.offY.fill(0);
      this.velX.fill(0);
      this.velY.fill(0);
    }
  }

  private tick = (_now: number, dt: number): void => {
    const pose = this.pose;
    if (!pose || !this.atlas) return;
    this.time += dt;

    this.formed += (pose.formed - this.formed) * Math.min(1, dt * 14);
    if (Math.abs(pose.formed - this.formed) < 0.002) this.formed = pose.formed;
    this.shown += (pose.shown - this.shown) * Math.min(1, dt * 12);
    if (Math.abs(pose.shown - this.shown) < 0.01) this.shown = pose.shown;
    const moving = this.formed !== pose.formed || this.shown !== pose.shown;

    // With nobody touching it the light drifts for a while, then rests.
    const alone = this.time - this.touchedAt;
    const opening = this.openPane(dt);
    const drifting =
      pose.shown > 0 &&
      this.formed > 0.9 &&
      alone > 1.5 &&
      alone < PORTRAIT.drift &&
      this.slow < 20;
    if (this.touchedAt === -Infinity && this.formed > 0.9)
      this.touchedAt = this.time - 1.5;
    if (drifting) {
      if (dt >= 0.05) this.slow++;
      this.aimX = 0.5 + 0.75 * Math.sin(this.time * 0.8 - 1.2);
      this.aimY = 0.2 + 0.25 * Math.cos(this.time * 0.55);
    }
    const ease = Math.min(1, dt * 7);
    this.lampX += (this.aimX - this.lampX) * ease;
    this.lampY += (this.aimY - this.lampY) * ease;
    const lit =
      Math.abs(this.aimX - this.lampX) + Math.abs(this.aimY - this.lampY) < 0.004;

    if (this.loose) this.settle(Math.min(dt, 1 / 40));
    const writing = this.time - this.wordsAt < PORTRAIT.rewrite + 0.1;
    const busy = moving || opening || this.loose || writing || !lit || drifting;

    this.sinceDraw += dt;
    if (
      this.dirty ||
      moving ||
      opening ||
      this.loose ||
      !busy ||
      this.sinceDraw >= DRAW
    ) {
      this.sinceDraw = 0;
      if (writing) this.inkWidth = 0;
      this.dirty = false;
      this.draw(pose);
    }
    if (!busy) this.loop.sleep();
  };

  private loop = createLoop(this.tick);

  /** Returns true while the opening in the photo is still changing. */
  private openPane(dt: number): boolean {
    const wanted = this.paneOpen && this.pose?.shown === 0 ? 1 : 0;
    if (this.pane === 0 && wanted === 0) return false;
    this.pane += (wanted - this.pane) * Math.min(1, dt * 9);
    if (Math.abs(wanted - this.pane) < 0.01) this.pane = wanted;
    let lagging = 0;
    this.trail.forEach((point, i) => {
      const pull = Math.min(1, dt * PORTRAIT.pane.follow[i]);
      point.x += (this.handX - point.x) * pull;
      point.y += (this.handY - point.y) * pull;
      lagging = Math.max(
        lagging,
        Math.abs(this.handX - point.x) + Math.abs(this.handY - point.y)
      );
    });
    return this.pane !== wanted || lagging > 0.5;
  }

  /** Leaves only the letters inside the opening, one whole letter at a time. */
  private cutPane({ frame }: Pose): void {
    const { cols, rows, hatch, trail } = this;
    const { radius, ragged } = PORTRAIT.pane;
    const { alpha } = hatch;
    const cw = frame.w / cols;
    const ch = frame.h / rows;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const i = row * cols + col;
        const x = frame.x + (col + 0.5) * cw;
        const y = frame.y + (row + 0.5) * ch;
        let near = Infinity;
        for (let k = 0; k < trail.length; k++) {
          const size = this.pose!.card!.w * radius * this.pane * (1 - k * 0.2);
          const d = Math.hypot(x - trail[k].x, y - trail[k].y) / Math.max(1, size);
          if (d < near) near = d;
        }
        const grain = ((Math.sin(i * 12.9898) * 43758.5453) % 1) * ragged;
        alpha[i * 4 + 3] = near < 1 - Math.abs(grain) ? 255 : 0;
      }
    }
    hatch.flush();
    const { ctx } = this;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "destination-in";
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(hatch.canvas, frame.x, frame.y, frame.w, frame.h);
    ctx.imageSmoothingEnabled = true;
    ctx.globalCompositeOperation = "source-over";
  }

  private draw(pose: Pose): void {
    const { ctx, cols } = this;
    const paned = this.pane > 0 && pose.shown === 0 && pose.card !== null;
    const shown = paned ? 1 : this.shown;
    const hidden = shown <= 0.004 || this.formed <= 0.004;
    this.canvas.style.visibility = hidden ? "hidden" : "visible";
    if (hidden || !this.atlas) return;
    ctx.clearRect(0, 0, this.w, this.h);

    const { frame, card } = pose;
    const flying = this.formed < 1;
    const placed = flying || this.loose ? this.gather(pose) : 0;

    ctx.save();
    if (card && !flying) {
      ctx.beginPath();
      ctx.rect(card.x, card.y, card.w, card.h);
      ctx.clip();
    }
    ctx.imageSmoothingQuality = "high";
    if (paned && card) {
      ctx.fillStyle = ink();
      ctx.fillRect(card.x, card.y, card.w, card.h);
    }

    this.shine(pose, flying || this.loose ? this.hold : null, !flying);
    ctx.globalAlpha = shown;
    ctx.drawImage(this.under.canvas, frame.x, frame.y, frame.w, frame.h);

    if (!flying) {
      this.stamp(frame);
      const { ink, lit } = this;
      lit.resize(ink.canvas.width, ink.canvas.height);
      const pen = lit.pen;
      if (pen) {
        pen.globalCompositeOperation = "copy";
        pen.drawImage(ink.canvas, 0, 0);
        pen.globalCompositeOperation = "destination-in";
        pen.drawImage(this.glow.canvas, 0, 0, lit.canvas.width, lit.canvas.height);
      }
      ctx.drawImage(lit.canvas, frame.x, frame.y, frame.w, frame.h);
    }

    const size = this.letterSize(frame.w / cols);
    for (let n = 0; n < placed; n += 4) {
      const i = this.queue[n];
      ctx.globalAlpha = onLetter(this.queue[n + 3]) * shown;
      this.letter(ctx, i, this.queue[n + 1], this.queue[n + 2], size);
    }
    if (paned) this.cutPane(pose);
    ctx.restore();
  }

  /** Queues the letters that are away from home. The rest are on the stamped sheet. */
  private gather(pose: Pose): number {
    const { frame, land, melt } = pose;
    const shape = frame.h / frame.w;
    const flying = this.formed < 1;
    let queued = 0;

    for (let i = 0; i < this.count; i++) {
      const strayed = Math.abs(this.offX[i]) + Math.abs(this.offY[i]);
      if (!flying && strayed < 0.4) {
        this.hold[this.index[i]] = 1;
        continue;
      }
      this.hold[this.index[i]] = 0;
      const u = this.u[i];
      const v = this.v[i];
      let x = frame.x + u * frame.w + this.offX[i];
      let y = frame.y + v * frame.h + this.offY[i];
      let arrived = 1;
      if (flying) {
        const wait = 0.06 + 0.32 * (1 - v) + 0.2 * this.seed[i];
        const t = Math.max(0, Math.min(1, (this.formed - wait) / 0.42));
        if (t <= 0) continue;
        arrived = t * t * (3 - 2 * t);
        const bow = Math.sin(arrived * Math.PI) * (this.seed[i] - 0.5) * 260;
        x = this.fromX[i] + (x - this.fromX[i]) * arrived + bow;
        y = this.fromY[i] + land + (y - this.fromY[i] - land) * arrived;
      }

      this.hold[this.index[i]] = Math.max(0, 1 - strayed / 14) * arrived ** 6 * 0.999;

      let light = shade(
        this.tone[i],
        this.nx[i],
        this.ny[i],
        this.nz[i],
        u,
        v,
        this.lampX,
        this.lampY,
        shape,
        melt
      );
      light = 0.6 + (light - 0.6) * arrived;
      if (light < 0.05) continue;
      this.queue[queued++] = i;
      this.queue[queued++] = x;
      this.queue[queued++] = y;
      this.queue[queued++] = light;
    }
    return queued;
  }

  private shine(pose: Pose, hold: Float32Array | null, letters: boolean): void {
    const { relief, pixel, above, points } = this;
    const { width, height } = this.under.canvas;
    const under = this.under.alpha;
    const glow = this.glow.alpha;
    const shape = pose.frame.h / pose.frame.w;
    const strength = 255 * (PORTRAIT.under + 0.4 * (1 - this.cols / PORTRAIT.maxCols));
    for (let i = 0; i < points; i++) {
      const at = pixel[i];
      const light = shade(
        relief[i * 4],
        relief[i * 4 + 1],
        relief[i * 4 + 2],
        relief[i * 4 + 3],
        ((at % width) + 0.5) / width,
        (((at / width) | 0) + 0.5) / height,
        this.lampX,
        this.lampY,
        shape,
        pose.melt
      );
      const held = hold ? hold[above[i]] : 1;
      under[at * 4 + 3] = light * Math.sqrt(light) * strength * held;
      if (letters)
        glow[at * 4 + 3] = light < 0.05 || held < 1 ? 0 : onLetter(light) * 255;
    }
    this.under.flush();
    if (letters) this.glow.flush();
  }

  private stamp(frame: Box): void {
    const drift = this.inkWidth / frame.w;
    if (drift > 0.95 && drift < 1.3) return;
    this.inkWidth = frame.w;
    const { ink, dpr } = this;
    ink.resize(Math.ceil(frame.w * dpr), Math.ceil(frame.h * dpr));
    const pen = ink.pen;
    if (!pen) return;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, ink.canvas.width, ink.canvas.height);
    pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    const size = this.letterSize(frame.w / this.cols);
    for (let i = 0; i < this.count; i++) {
      this.letter(pen, i, this.u[i] * frame.w, this.v[i] * frame.h, size);
    }
  }

  private letterSize(cell: number): number {
    return (cell * PORTRAIT.letter * BASE_SIZE) / 26;
  }

  private letter(
    ctx: CanvasRenderingContext2D,
    i: number,
    x: number,
    y: number,
    size: number
  ): void {
    const { atlas } = this;
    if (!atlas) return;
    let g = this.next[i];
    const written = (this.time - this.wordsAt) / PORTRAIT.rewrite;
    if (written < 1) {
      const turn = written * 1.25 - this.v[i];
      if (turn < 0) g = this.glyph[i];
      else if (turn < 0.2) g = (Math.random() * atlas.perWeight) | 0;
    }
    const { cell } = atlas;
    const s = size * (0.9 + 0.25 * this.tone[i]);
    ctx.drawImage(
      atlas.canvas,
      (g % atlas.cols) * cell,
      ((g / atlas.cols) | 0) * cell,
      cell,
      cell,
      x - s / 2,
      y - s / 2,
      s,
      s
    );
  }
}

const onLetter = (light: number) => Math.min(1, 0.1 + light * 1.1);

/** An offscreen canvas that keeps its size until asked for another. */
class Sheet {
  readonly canvas = document.createElement("canvas");
  readonly pen = this.canvas.getContext("2d");

  resize(width: number, height: number): void {
    if (this.canvas.width === width && this.canvas.height === height) return;
    this.canvas.width = width;
    this.canvas.height = height;
  }
}

/** Paper-coloured light, set through its alpha one pixel at a time. */
class Bitmap extends Sheet {
  private data = new ImageData(1, 1);

  get alpha(): Uint8ClampedArray {
    return this.data.data;
  }

  resize(width: number, height: number): void {
    super.resize(width, height);
    this.data = new ImageData(width, height);
  }

  flush(): void {
    const { pen, canvas } = this;
    if (!pen) return;
    pen.putImageData(this.data, 0, 0);
    pen.globalCompositeOperation = "source-in";
    pen.fillStyle = paper();
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.globalCompositeOperation = "source-over";
  }
}

const FIELDS = [
  "u",
  "v",
  "tone",
  "nx",
  "ny",
  "nz",
  "seed",
  "fromX",
  "fromY",
  "offX",
  "offY",
  "velX",
  "velY",
] as const;
