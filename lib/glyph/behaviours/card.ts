import type { GlyphBehaviour, GlyphSurface } from "../surface";
import { ink, mono, token } from "../../theme";

/** One letter: its centre and font size, in pixels of the card. */
export interface Spot {
  char: string;
  x: number;
  y: number;
  size: number;
}

/** What is printed on the card at rest, and the room left once the title has moved up. */
export interface CardFace {
  title: Spot[];
  lines: Spot[][];
  /** Where the title goes: just after the card's number. */
  label: { x: number; y: number };
  size: number;
  area: { x: number; y: number; w: number; h: number };
}

const IN = 0.46;
const OUT = 0.36;

/** From the centre of a line of Geist to its baseline, as a share of the font size. */
export const BASELINE = 0.355;
/** Width of a Geist Mono character, as a share of the font size. */
export const ADVANCE = 0.6;

/** Strength of the small lines at rest, as in --ink-metadata. */
export const PRINTED = 0.72;

const ease = (t: number) => t * t * (3 - 2 * t);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** A card that acts out its subject: its letters leave their places, and return to exactly the same ones. */
export abstract class CardBehaviour implements GlyphBehaviour {
  /** Called once the card looks as it did before. */
  onHome: (() => void) | null = null;

  protected face: CardFace | null = null;
  /** Seconds since it was entered. */
  protected clock = 0;
  protected leaving = false;
  private live = 0;
  private still = false;

  protected abstract begin(face: CardFace): void;
  protected abstract depart(): void;
  /** Returns true once nothing moves. */
  protected abstract step(s: GlyphSurface, dt: number): boolean;
  /** `out` runs from 0 to 1 as the letters go home. */
  protected abstract draw(ctx: CanvasRenderingContext2D, out: number): void;

  get away(): boolean {
    return this.live > 0;
  }

  /** Turns back when it was already on its way home. */
  stay(): void {
    this.leaving = false;
  }

  enter(face: CardFace): void {
    this.face = face;
    this.leaving = false;
    this.still = false;
    this.clock = 0;
    this.live = 0.001;
    this.begin(face);
  }

  leave(): void {
    if (this.live === 0 || this.leaving) return;
    this.leaving = true;
    this.still = false;
    this.depart();
  }

  /** Back to rest at once, for when the card is resized or opened. */
  reset(): void {
    if (this.live === 0) return;
    this.live = 0;
    this.leaving = false;
    this.onHome?.();
  }

  wake(): void {
    this.still = false;
  }

  layout(): void {
    this.reset();
  }

  isActive(): boolean {
    return this.live > 0;
  }

  isResting(): boolean {
    return this.still;
  }

  update(s: GlyphSurface, dt: number): void {
    s.p.count = 0;
    if (!this.face || this.live === 0) return;
    this.clock += dt;
    if (this.leaving) {
      this.live = Math.max(0, this.live - dt / OUT);
      if (this.live === 0) {
        this.leaving = false;
        this.onHome?.();
        return;
      }
    } else {
      this.live = Math.min(1, this.live + dt / IN);
    }
    const quiet = this.step(s, dt);
    this.still = quiet && !this.leaving && this.live === 1;
  }

  paint(s: GlyphSurface): void {
    if (!this.face || this.live === 0) return;
    const { ctx } = s;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = ink();
    this.paintTitle(ctx);
    this.draw(ctx, this.leaving ? ease(1 - this.live) : 0);
    ctx.restore();
  }

  /** The title's letters as they are drawn now. */
  title(): Spot[] {
    const { face } = this;
    if (!face) return [];
    const t = ease(this.live);
    return face.title.map((spot, i) => ({
      char: spot.char,
      x: mix(spot.x, face.label.x + (i + 0.5) * face.size * (ADVANCE + 0.06), t),
      y: mix(spot.y, face.label.y, t),
      size: mix(spot.size, face.size, t),
    }));
  }

  private paintTitle(ctx: CanvasRenderingContext2D): void {
    const family = this.live > 0.6 ? mono() : token("--font-display", "sans-serif");
    for (const { char, x, y, size } of this.title()) {
      ctx.font = `500 ${size}px ${family}`;
      ctx.fillText(char, x, y + size * BASELINE);
    }
  }
}
