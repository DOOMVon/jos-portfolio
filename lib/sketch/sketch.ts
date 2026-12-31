import { getAtlas, textGlyph, type GlyphAtlas } from "../glyph/atlas";
import { ATLAS_FONT_PX, CHARSET, MAX_DPR } from "../glyph/config";
import { BASE_SIZE } from "../glyph/renderer";
import { createLoop } from "../glyph/ticker";
import { leaf } from "../foil";
import { ink, mono, paper } from "../theme";
import { did } from "../visit";

export type Tool = "pencil" | "eraser";

export interface Letter {
  x: number;
  y: number;
  angle: number;
  /** When it was written, by the clock of the page. */
  at: number;
}

export interface Line {
  /** x and y pairs, in pixels. */
  pts: number[];
  letters: Letter[];
  /** Drawn from right to left, so the words run the other way. */
  back: boolean;
  /** Drawn by the page itself, so it is never kept. */
  ghost: boolean;
}

interface Loose {
  char: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  life: number;
}

interface Flight {
  char: string;
  x: number;
  y: number;
  tx: number;
  ty: number;
  delay: number;
}

interface Ripple {
  x: number;
  y: number;
  t: number;
  power: number;
}

/** One stroke of the page's own hand. */
export interface Move {
  path: Array<[number, number]>;
  seconds: number;
  tool?: Tool;
}

const GAP = 18;
const DOT = 1.7;
const SEGMENT = 5;
const RUBBER = 17;
const MARKER = 17;
const RIPPLE_S = 1.1;
const FLIGHT_S = 0.95;
/** How long the page shows its own ending before it is your turn. */
const SHOWN_S = 3.2;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, lo: number, hi: number) =>
  v < lo ? lo : v > hi ? hi : v;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) =>
  t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const noise = () => CHARSET[(Math.random() * CHARSET.length) | 0];

/** A page you can draw on. On its own it is only paper and a pencil. */
export class Sketch {
  protected w = 1;
  protected h = 1;
  protected clock = 0;
  protected lines: Line[] = [];
  protected ctx: CanvasRenderingContext2D;
  /** How strong the drawing is, once an ending is written over it. */
  protected faded = 0;
  protected showing = false;
  /** Letters are this tall. Lines are half as thick as that. */
  protected size = 13;

  private dpr = 0;
  private inkAtlas: GlyphAtlas | null = null;
  private paperAtlas: GlyphAtlas | null = null;
  private loop = createLoop((_, dt) => this.frame(dt));
  private current: Line | null = null;
  private rubbing: [number, number] | null = null;
  private loose: Loose[] = [];
  private verse: Flight[] = [];
  private verseAt = 0;
  private ripples: Ripple[] = [];
  private script: Move[] = [];
  private scriptT = 0;
  private hand: { x: number; y: number; tool: Tool } | null = null;
  private live = false;
  private shown = false;

  /** Called with every line that should be kept, from 0 to 1. */
  onKeep: (lines: number[][]) => void = () => {};

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable");
    this.ctx = ctx;
  }

  /** What a line turns into. Empty for a plain pencil line. */
  protected get thread(): string {
    return "";
  }
  protected get dotted(): boolean {
    return this.thread !== "";
  }
  /** Whether what is drawn here is still there on the next visit. */
  protected get kept(): boolean {
    return true;
  }
  protected arrange(): void {}
  protected restart(): void {}
  /** Moves the scene. Returns whether anything is still going on. */
  protected play(_dt: number): boolean {
    return false;
  }
  protected paintUnder(): void {}
  protected paintOver(): void {}
  protected drawn(_line: Line): void {}
  protected drawing(_line: Line, _x: number, _y: number): void {}
  protected rubbed(_x: number, _y: number, _r: number): void {}
  protected demo(): Move[] {
    return [];
  }

  resize(w: number, h: number): void {
    const { canvas } = this;
    if (w < 1 || h < 1) return;
    const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    const sx = w / this.w;
    const sy = h / this.h;
    const first = this.w === 1;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.size = clamp(w * 0.026, 12, 14);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    if (!first) {
      for (const line of this.lines) {
        for (let i = 0; i < line.pts.length; i += 2) {
          line.pts[i] *= sx;
          line.pts[i + 1] *= sy;
        }
        this.write(line);
      }
    }
    this.stopShow();
    this.verse = [];
    this.loose = [];
    this.arrange();
    this.restart();
    this.wake();
  }

  load(lines: number[][]): void {
    this.lines = lines.map((flat) => {
      const line = this.line(false);
      line.pts = flat.map((v, i) => v * (i % 2 ? this.h : this.w));
      this.write(line);
      return line;
    });
    this.wake();
  }

  /** The page is open in front of the reader, or no longer is. */
  setLive(live: boolean, auto: boolean): void {
    if (live === this.live) return;
    this.live = live;
    if (!live) {
      this.end();
      if (this.showing) {
        this.stopShow();
        this.restart();
        this.shown = false;
      }
      return;
    }
    if (auto && !this.shown && this.lines.length === 0) this.show();
    this.wake();
  }

  destroy(): void {
    this.loop.sleep();
  }

  /** Gives the pixels back while the page is far away. */
  release(): void {
    this.loop.sleep();
    this.canvas.width = this.canvas.height = 1;
    this.dpr = 0;
  }

  wake(): void {
    if (this.dpr > 0) this.loop.wake();
  }

  /** The page draws the answer itself. */
  show(): void {
    const script = this.demo();
    if (script.length === 0) return;
    this.scatterAll();
    this.keep();
    this.restart();
    this.shown = true;
    this.showing = true;
    this.script = script;
    this.scriptT = -0.35;
    this.wake();
  }

  clear(): void {
    this.stopShow();
    this.scatterAll();
    this.keep();
    this.restart();
    this.wake();
  }

  begin(x: number, y: number, tool: Tool): void {
    if (this.showing) {
      this.stopShow();
      this.restart();
    } else if (this.verse.length > 0) {
      this.scatterAll();
      this.restart();
    }
    this.put(x, y, tool, false);
  }

  move(x: number, y: number): void {
    if (this.rubbing) this.rub(x, y);
    else if (this.current) this.extend(this.current, x, y);
    this.wake();
  }

  end(): void {
    const line = this.current;
    this.current = null;
    if (this.rubbing) {
      this.rubbing = null;
      this.keep();
    }
    if (!line) return;
    if (line.pts.length < 4) line.pts.push(line.pts[0] + 1, line.pts[1]);
    line.back = line.pts[line.pts.length - 2] < line.pts[0] - 4;
    if (!line.ghost) did("lines");
    this.drawn(line);
    this.keep();
    this.wake();
  }

  private put(x: number, y: number, tool: Tool, ghost: boolean): void {
    if (tool === "eraser") {
      this.rubbing = [x, y];
      this.rub(x, y);
    } else {
      this.current = this.line(ghost);
      this.current.pts.push(x, y);
      this.lines.push(this.current);
      this.drawing(this.current, x, y);
    }
    this.wake();
  }

  private line(ghost: boolean): Line {
    return { pts: [], letters: [], back: false, ghost };
  }

  private extend(line: Line, x: number, y: number): void {
    const { pts } = line;
    const x0 = pts[pts.length - 2];
    const y0 = pts[pts.length - 1];
    const d = Math.hypot(x - x0, y - y0);
    if (d < 2.5) return;
    const steps = Math.ceil(d / SEGMENT);
    for (let i = 1; i <= steps; i++) {
      const px = mix(x0, x, i / steps);
      const py = mix(y0, y, i / steps);
      pts.push(px, py);
      this.drawing(line, px, py);
    }
    this.write(line);
  }

  /** Sets the words of the page along a line. Letters already there stay. */
  private write(line: Line): void {
    if (!this.thread) return;
    const { pts, letters } = line;
    const step = this.size * 0.68;
    const next: Letter[] = [];
    let gone = 0;
    let due = step / 2;
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const dx = pts[i + 2] - pts[i];
      const dy = pts[i + 3] - pts[i + 1];
      const d = Math.hypot(dx, dy);
      while (d > 0 && gone + d >= due) {
        const t = (due - gone) / d;
        const from = Math.max(0, i - 2);
        const to = Math.min(pts.length - 2, i + 4);
        next.push({
          x: pts[i] + dx * t,
          y: pts[i + 1] + dy * t,
          angle: Math.atan2(pts[to + 1] - pts[from + 1], pts[to] - pts[from]),
          at: letters[next.length]?.at ?? this.clock,
        });
        due += step;
      }
      gone += d;
    }
    line.letters = next;
  }

  private charOn(line: Line, i: number): string {
    const at = line.back ? line.letters.length - 1 - i : i;
    return this.thread[at % this.thread.length];
  }

  private rub(x: number, y: number): void {
    const [x0, y0] = this.rubbing ?? [x, y];
    const steps = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0) / 6));
    for (let s = 1; s <= steps; s++) {
      const px = mix(x0, x, s / steps);
      const py = mix(y0, y, s / steps);
      this.rubbed(px, py, RUBBER);
      this.lines = this.lines.flatMap((line) => this.cut(line, px, py));
    }
    this.rubbing = [x, y];
  }

  private cut(line: Line, x: number, y: number): Line[] {
    const { pts } = line;
    let touched = false;
    const parts: number[][] = [[]];
    for (let i = 0; i < pts.length; i += 2) {
      if (Math.hypot(pts[i] - x, pts[i + 1] - y) < RUBBER) {
        touched = true;
        if (parts[parts.length - 1].length > 0) parts.push([]);
      } else parts[parts.length - 1].push(pts[i], pts[i + 1]);
    }
    if (!touched) return [line];
    line.letters.forEach((letter, i) => {
      if (Math.hypot(letter.x - x, letter.y - y) < RUBBER) {
        this.drop(this.charOn(line, i), letter.x, letter.y, letter.angle);
      }
    });
    return parts
      .filter((part) => part.length > 2)
      .map((part) => {
        const piece: Line = { ...line, pts: part, letters: [] };
        this.write(piece);
        for (const letter of piece.letters) letter.at = this.clock - 1;
        return piece;
      });
  }

  /** Lets a letter fall off the page. */
  protected drop(char: string, x: number, y: number, angle = 0, throwing = 60): void {
    if (char === " " || this.loose.length > 500) return;
    this.loose.push({
      char,
      x,
      y,
      vx: (Math.random() - 0.5) * throwing * 2,
      vy: -Math.random() * throwing * 1.6,
      angle,
      spin: (Math.random() - 0.5) * 7,
      life: 1,
    });
  }

  /** Breaks the lines into their letters. */
  protected breakLines(which: (line: Line) => boolean = () => true): Letter[] {
    const broken: Letter[] = [];
    this.lines = this.lines.filter((line) => {
      if (!which(line)) return true;
      line.letters.forEach((letter, i) => {
        broken.push(letter);
        this.drop(this.charOn(line, i), letter.x, letter.y, letter.angle);
      });
      return false;
    });
    return broken;
  }

  private scatterAll(): void {
    this.breakLines();
    for (const { char, tx, ty } of this.verse) this.drop(char, tx, ty);
    this.verse = [];
  }

  protected stopShow(): void {
    if (!this.showing) return;
    this.showing = false;
    this.script = [];
    this.hand = null;
    this.current = null;
    this.rubbing = null;
    this.breakLines((line) => line.ghost);
    for (const { char, tx, ty } of this.verse) this.drop(char, tx, ty);
    this.verse = [];
  }

  /** Writes the last words with letters that come from `from`. */
  protected say(text: string, y: number, from: Array<{ x: number; y: number }>): void {
    const size = this.verseSize;
    const step = size * 0.64;
    const room = Math.floor((this.w * 0.84) / step);
    const rows: string[] = [];
    let row = "";
    for (const word of text.split(" ")) {
      if (row && row.length + word.length + 1 > room) {
        rows.push(row);
        row = word;
      } else row = row ? `${row} ${word}` : word;
    }
    rows.push(row);
    const lead = size * 1.6;
    rows.forEach((line, r) => {
      const left = (this.w - (line.length - 1) * step) / 2;
      const ty = y + (r - (rows.length - 1) / 2) * lead;
      Array.from(line, (char, i) => {
        if (char === " ") return;
        const source = from[(Math.random() * from.length) | 0] ?? { x: this.w / 2, y };
        this.verse.push({
          char,
          x: source.x,
          y: source.y,
          tx: left + i * step,
          ty,
          delay: Math.random() * 0.4 + r * 0.12,
        });
      });
    });
    this.verseAt = this.clock;
  }

  private get verseSize(): number {
    return clamp(this.w * 0.042, 15, 23);
  }

  protected get said(): boolean {
    return this.verse.length > 0;
  }

  protected ripple(x: number, y: number, power: number): void {
    if (this.ripples.length > 5) this.ripples.shift();
    this.ripples.push({ x, y, t: 0, power });
  }

  private keep(): void {
    if (!this.kept) return;
    this.onKeep(
      this.lines
        .filter((line) => !line.ghost)
        .map(({ pts }) =>
          pts.map((v, i) => Math.round((v / (i % 2 ? this.h : this.w)) * 1e4) / 1e4)
        )
    );
  }

  private frame(dt: number): void {
    this.clock += dt;
    let busy = this.perform(dt);
    if (this.play(dt)) busy = true;

    for (const letter of this.loose) {
      letter.vy += 1300 * dt;
      letter.x += letter.vx * dt;
      letter.y += letter.vy * dt;
      letter.angle += letter.spin * dt;
      letter.life -= dt * 1.1;
    }
    this.loose = this.loose.filter(({ life, y }) => life > 0 && y < this.h + 20);
    for (const ripple of this.ripples) ripple.t += dt / RIPPLE_S;
    this.ripples = this.ripples.filter(({ t }) => t < 1);

    const over = this.said ? 1 : 0;
    this.faded += (over - this.faded) * Math.min(1, dt * 5);
    if (Math.abs(over - this.faded) < 0.004) this.faded = over;

    const age = this.clock - this.verseAt;
    if (this.showing && this.script.length === 0 && this.said && age > SHOWN_S) {
      this.stopShow();
      this.restart();
    }
    this.paint();

    const last = this.lines[this.lines.length - 1];
    const settling = last?.letters.length
      ? this.clock - last.letters[last.letters.length - 1].at < 0.5
      : false;
    if (
      !busy &&
      !settling &&
      !this.showing &&
      !this.current &&
      this.loose.length === 0 &&
      this.ripples.length === 0 &&
      this.faded === over &&
      (!this.said || age > FLIGHT_S + 1)
    ) {
      this.loop.sleep();
    }
  }

  /** Plays the page's own hand. */
  private perform(dt: number): boolean {
    const [move] = this.script;
    if (!move) return false;
    if (!this.live) return true;
    const before = this.scriptT;
    this.scriptT += dt / move.seconds;
    if (this.scriptT < 0) return true;
    const { path, tool = "pencil" } = move;
    const along = easeInOut(Math.min(1, this.scriptT)) * (path.length - 1);
    const i = Math.min(path.length - 2, Math.floor(along));
    const x = mix(path[i][0], path[i + 1][0], along - i);
    const y = mix(path[i][1], path[i + 1][1], along - i);
    if (before < 0) this.put(path[0][0], path[0][1], tool, true);
    this.hand = { x, y, tool };
    if (this.rubbing) this.rub(x, y);
    else if (this.current) this.extend(this.current, x, y);
    if (this.scriptT < 1) return true;

    const line = this.current;
    this.current = null;
    this.rubbing = null;
    if (line) {
      line.back = line.pts[line.pts.length - 2] < line.pts[0];
      this.drawn(line);
    }
    this.script.shift();
    this.scriptT = -0.18;
    if (this.script.length === 0) this.hand = null;
    return true;
  }

  private paint(): void {
    const { ctx, dpr } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    if (this.dotted) this.paintDots();
    this.paintUnder();
    this.paintLines();
    this.paintOver();
    for (const { char, x, y, angle, life } of this.loose) {
      this.stamp(char, x, y, this.size, angle, Math.min(1, life * 1.8));
    }
    this.paintVerse();
    if (this.hand) this.paintHand(this.hand);
    ctx.globalAlpha = 1;
  }

  private paintDots(): void {
    const { ctx, w, h, ripples } = this;
    const left = (w % GAP) / 2 + GAP / 2;
    const top = (h % GAP) / 2 + GAP / 2;
    ctx.fillStyle = ink();
    ctx.globalAlpha = 0.24;
    ctx.beginPath();
    for (let y0 = top; y0 < h; y0 += GAP) {
      for (let x0 = left; x0 < w; x0 += GAP) {
        let x = x0;
        let y = y0;
        let grow = 0;
        for (const ripple of ripples) {
          const dx = x0 - ripple.x;
          const dy = y0 - ripple.y;
          const d = Math.hypot(dx, dy) || 1;
          const off = (d - easeOut(ripple.t) * w * 0.9) / 34;
          if (off < -2.4 || off > 2.4) continue;
          const lift = Math.exp(-off * off) * (1 - ripple.t) * ripple.power;
          x += (dx / d) * lift * 9;
          y += (dy / d) * lift * 9;
          grow += lift * 1.8;
        }
        const s = DOT + grow;
        ctx.rect(x - s / 2, y - s / 2, s, s);
      }
    }
    ctx.fill();
  }

  private paintLines(): void {
    const { ctx, clock, thread } = this;
    const strength = 1 - this.faded * 0.86;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    this.highlight(strength);
    if (!thread) return;
    ctx.strokeStyle = ink();
    ctx.lineWidth = 1.8;
    for (const { pts } of this.lines) {
      if (pts.length < 4) continue;
      ctx.globalAlpha = 0.16 * strength;
      this.trace(pts, 0);
      if (this.current?.pts !== pts) continue;
      // The end of a line is still pencil. Behind it, the words arrive.
      ctx.globalAlpha = 0.9;
      this.trace(pts, Math.max(0, pts.length - 14));
    }
    for (const line of this.lines) {
      for (let i = 0; i < line.letters.length; i++) {
        const { x, y, angle, at } = line.letters[i];
        const char = this.charOn(line, i);
        if (char === " ") continue;
        const age = clamp((clock - at) / 0.42, 0, 1);
        const turn = line.back ? angle + Math.PI : angle;
        this.stamp(
          age < 0.7 ? noise() : char,
          x,
          y,
          this.size * mix(1.7, 1, easeOut(age)),
          turn,
          Math.min(1, age * 3) * strength
        );
      }
    }
  }

  private trace(pts: number[], from: number): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.moveTo(pts[from], pts[from + 1]);
    for (let i = from + 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.stroke();
  }

  /** The foil under every line. One stroke for all, so it is even where they cross. */
  private highlight(strength: number): void {
    const { ctx } = this;
    ctx.beginPath();
    for (const { pts } of this.lines) {
      if (pts.length < 4) continue;
      ctx.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    }
    ctx.save();
    // What is drawn beneath stays readable, as under a real marker.
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = strength;
    ctx.strokeStyle = leaf(ctx);
    ctx.lineWidth = MARKER;
    ctx.stroke();
    ctx.restore();
  }

  private paintVerse(): void {
    const age = this.clock - this.verseAt;
    const size = this.verseSize;
    for (const { char, x, y, tx, ty, delay } of this.verse) {
      const t = clamp((age - delay) / FLIGHT_S, 0, 1);
      if (t <= 0) continue;
      const e = easeInOut(t);
      const swing = Math.sin(t * Math.PI);
      this.stamp(
        t < 0.82 ? noise() : char,
        mix(x, tx, e) + swing * (ty - y) * 0.16,
        mix(y, ty, e) + swing * 34,
        mix(this.size, size, e),
        swing * 0.9,
        Math.min(1, t * 5)
      );
    }
  }

  private paintHand({ x, y, tool }: { x: number; y: number; tool: Tool }): void {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.translate(x, y);
    ctx.rotate(-0.9);
    ctx.fillStyle = paper();
    ctx.strokeStyle = ink();
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    if (tool === "eraser") ctx.rect(-4, -11, 34, 22);
    else {
      ctx.moveTo(0, 0);
      ctx.lineTo(13, -6);
      ctx.lineTo(56, -6);
      ctx.lineTo(56, 6);
      ctx.lineTo(13, 6);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = ink();
    ctx.beginPath();
    if (tool === "eraser") ctx.rect(12, -11, 18, 22);
    else {
      ctx.moveTo(0, 0);
      ctx.lineTo(6, -2.8);
      ctx.lineTo(6, 2.8);
      ctx.closePath();
      ctx.rect(48, -6, 8, 12);
    }
    ctx.fill();
    ctx.restore();
  }

  /** Prints one letter, centred on a spot. */
  protected stamp(
    char: string,
    x: number,
    y: number,
    size: number,
    angle = 0,
    alpha = 1,
    light = false
  ): void {
    if (alpha <= 0.01 || char === " ") return;
    const { ctx, dpr } = this;
    const atlas = light
      ? (this.paperAtlas ??= getAtlas(mono(), paper(), dpr))
      : (this.inkAtlas ??= getAtlas(mono(), ink(), dpr));
    const { cell, cols } = atlas;
    const g = textGlyph(atlas, char);
    const box = (BASE_SIZE * size) / ATLAS_FONT_PX;
    const cos = Math.cos(angle) * dpr;
    const sin = Math.sin(angle) * dpr;
    ctx.globalAlpha = alpha;
    ctx.setTransform(cos, sin, -sin, cos, x * dpr, y * dpr);
    ctx.drawImage(
      atlas.canvas,
      (g % cols) * cell,
      ((g / cols) | 0) * cell,
      cell,
      cell,
      -box / 2,
      -box / 2,
      box,
      box
    );
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** Prints a word, centred on a spot and turned as one. */
  protected word(
    text: string,
    x: number,
    y: number,
    size: number,
    angle = 0,
    alpha = 1,
    light = false
  ): void {
    const step = size * 0.64;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (let i = 0; i < text.length; i++) {
      const off = (i - (text.length - 1) / 2) * step;
      this.stamp(text[i], x + cos * off, y + sin * off, size, angle, alpha, light);
    }
  }

  /** A small card with a word on it. */
  protected card(
    text: string,
    x: number,
    y: number,
    w: number,
    h: number,
    angle: number,
    solid: boolean,
    alpha = 1
  ): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = solid ? ink() : paper();
    ctx.strokeStyle = ink();
    ctx.lineWidth = 1.2;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.restore();
    this.word(text, x, y, this.size, angle, alpha, solid);
  }
}
