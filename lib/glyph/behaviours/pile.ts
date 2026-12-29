import type { GlyphSurface } from "../surface";
import { ink, mono, paper } from "../../theme";
import { ADVANCE, BASELINE, CardBehaviour, PRINTED, mix, type CardFace } from "./card";

interface Block {
  text: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  /** Where the word is printed on the card, if it is. */
  home: { x: number; y: number } | null;
  /** Seconds before it drops. */
  at: number;
}

const GRAVITY = 1900;
const STEP = 1 / 120;
const GAP = 3;
const HAND = 24;
const QUIET = 9;
const SLIDE = 3.2;
/** Share of the card the blocks may cover. */
const FILL = 0.62;

/** The names fall as blocks, stack up, and can be pushed about. */
export class PileBehaviour extends CardBehaviour {
  private blocks: Block[] = [];
  private commas: Array<{ x: number; y: number }> = [];
  private lag = 0;
  private calm = 0;
  private handX = 0;
  private handY = 0;
  private moveX = 0;
  private moveY = 0;
  private inside = false;

  constructor(private names: string[]) {
    super();
  }

  protected begin(face: CardFace): void {
    const { area, size, lines } = face;
    this.lag = 0;
    this.calm = 0;
    this.inside = false;
    this.commas = [];

    const printed = new Map<string, { x: number; y: number }>();
    for (const line of lines) {
      let from = 0;
      for (let i = 0; i <= line.length; i++) {
        const last = i === line.length;
        if (!last && line[i].char !== ",") continue;
        if (!last) this.commas.push(line[i]);
        const word = line.slice(from, i);
        if (word.length > 0) {
          printed.set(word.map((spot) => spot.char).join(""), {
            x: (word[0].x + word[word.length - 1].x) / 2,
            y: word[0].y,
          });
        }
        from = i + 1;
      }
    }

    const h = Math.round(size * 2.1);
    let drop = 0;
    let room = (area.w * area.h * FILL) / (h + GAP);
    const width = (text: string) => text.length * size * ADVANCE + size * 1.3 + GAP;
    const fitting = this.names.filter((text) => (room -= width(text)) > 0);
    this.blocks = fitting.map((text, i) => {
      const w = width(text);
      const home = printed.get(text) ?? null;
      const span = Math.max(0, area.w - w);
      const at = home ? 0.1 + (i % 6) * 0.03 : 0.22 + drop++ * 0.07;
      return {
        text,
        x: home?.x ?? area.x + w / 2 + ((i * 0.618034) % 1) * span,
        y: home?.y ?? area.y - h,
        vx: 0,
        vy: 0,
        w,
        h: h + GAP,
        home,
        at,
      };
    });
  }

  protected depart(): void {
    for (const block of this.blocks) block.vx = block.vy = 0;
  }

  protected step(s: GlyphSurface, dt: number): boolean {
    if (this.leaving || !this.face) return false;
    if (s.pointerInside) {
      this.moveX = this.inside ? (s.px - this.handX) / Math.max(dt, 0.008) : 0;
      this.moveY = this.inside ? (s.py - this.handY) / Math.max(dt, 0.008) : 0;
      this.handX = s.px;
      this.handY = s.py;
    } else {
      this.moveX = this.moveY = 0;
    }
    this.inside = s.pointerInside;
    if (this.moveX || this.moveY) this.shove();

    this.lag = Math.min(0.06, this.lag + dt);
    while (this.lag >= STEP) {
      this.lag -= STEP;
      this.fall();
    }

    let fastest = 0;
    for (const { vx, vy, at } of this.blocks) {
      if (this.clock < at) return false;
      fastest = Math.max(fastest, Math.abs(vx), Math.abs(vy));
    }
    this.calm = fastest < QUIET ? this.calm + dt : 0;
    return this.calm > 0.2;
  }

  private shove(): void {
    for (const block of this.blocks) {
      if (this.clock < block.at) continue;
      const nx = Math.max(
        block.x - block.w / 2,
        Math.min(this.handX, block.x + block.w / 2)
      );
      const ny = Math.max(
        block.y - block.h / 2,
        Math.min(this.handY, block.y + block.h / 2)
      );
      if (Math.hypot(this.handX - nx, this.handY - ny) > HAND) continue;
      const dx = block.x - this.handX;
      const dy = block.y - this.handY;
      const d = Math.hypot(dx, dy) || 1;
      const speed = Math.min(900, Math.hypot(this.moveX, this.moveY));
      block.vx += (dx / d) * speed * 0.14 + clamp(this.moveX, 900) * 0.12;
      block.vy += (dy / d) * speed * 0.08 + clamp(this.moveY, 900) * 0.1 - speed * 0.1;
      block.vx = clamp(block.vx, 420);
      block.vy = clamp(block.vy, 420);
      this.calm = 0;
    }
  }

  private fall(): void {
    const { area } = this.face!;
    const floor = area.y + area.h;
    const moving = this.blocks.filter((block) => this.clock >= block.at);
    for (const block of moving) {
      block.vy += GRAVITY * STEP;
      block.vx *= 0.995;
      block.x += block.vx * STEP;
      block.y += block.vy * STEP;
    }
    for (let pass = 0; pass < 6; pass++) {
      for (let i = 0; i < moving.length; i++) {
        for (let j = i + 1; j < moving.length; j++) meet(moving[i], moving[j]);
      }
      for (const block of moving) {
        const low = floor - block.h / 2;
        if (block.y > low) {
          block.y = low;
          if (block.vy > 0) block.vy = block.vy > 160 ? -block.vy * 0.2 : 0;
          block.vx *= 0.9;
        }
        const high = area.y + block.h / 2;
        if (block.y < high && block.vy < 0) block.vy *= 0.6;
        const min = area.x + block.w / 2;
        const max = area.x + area.w - block.w / 2;
        if (block.x < min || block.x > max) {
          block.x = Math.max(min, Math.min(max, block.x));
          block.vx *= -0.2;
        }
      }
    }
  }

  protected draw(ctx: CanvasRenderingContext2D, out: number): void {
    const { face } = this;
    if (!face) return;
    const { area, size } = face;
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x - 2, area.y, area.w + 4, area.h + 2);
    ctx.clip();
    ctx.font = `500 ${size}px ${mono()}`;

    for (const { x, y } of this.commas) {
      ctx.globalAlpha = Math.max(1 - this.clock * 8, out * 2 - 1, 0) * PRINTED;
      ctx.fillText(",", x, y + size * BASELINE);
    }
    for (const block of this.blocks) {
      const x = block.home ? mix(block.x, block.home.x, out) : block.x;
      const y = block.home ? mix(block.y, block.home.y, out) : block.y;
      const solid = Math.min(1, this.clock * 7) * Math.max(0, 1 - out * 1.5);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(clamp(block.vx * 0.0006, 0.3) * (1 - out));
      ctx.globalAlpha = solid;
      ctx.fillStyle = ink();
      const w = block.w - GAP;
      const h = block.h - GAP;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.globalAlpha = block.home ? Math.max(solid, PRINTED) : solid;
      ctx.fillStyle = solid > 0.5 ? paper() : ink();
      ctx.fillText(block.text, 0, size * BASELINE);
      ctx.restore();
    }
    ctx.restore();
  }
}

const clamp = (v: number, most: number) => Math.max(-most, Math.min(most, v));

/** Keeps two blocks apart. The upper one gives way, so stacks do not sink. */
function meet(a: Block, b: Block): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const overX = (a.w + b.w) / 2 - Math.abs(dx);
  const overY = (a.h + b.h) / 2 - Math.abs(dy);
  if (overX <= 0 || overY <= 0) return;

  if (overY <= overX) {
    const upper = dy > 0 ? a : b;
    const lower = dy > 0 ? b : a;
    upper.y -= overY;
    if (upper.vy > lower.vy) {
      const hit = upper.vy - lower.vy;
      upper.vy = lower.vy - (hit > 160 ? hit * 0.15 : 0);
    }
    const drag = (lower.vx - upper.vx) * 0.04;
    upper.vx += drag;
    lower.vx -= drag;
    // Past the edge of what carries it, a block slides off instead of balancing.
    const lean = upper.x - lower.x;
    if (Math.abs(lean) > lower.w * 0.42) upper.vx += Math.sign(lean) * SLIDE;
    return;
  }
  const side = dx > 0 ? 1 : -1;
  a.x -= (side * overX) / 2;
  b.x += (side * overX) / 2;
  if ((b.vx - a.vx) * side < 0) {
    const shared = (a.vx + b.vx) / 2;
    a.vx = b.vx = shared;
  }
}
