import { ink } from "../../theme";
import { Sketch, type Letter, type Line, type Move } from "../sketch";
import { body, World, type Body } from "../world";

const PRIZES = [
  "CERTIFICATE",
  "RANKING",
  "MEDAL",
  "PITCH",
  "JUDGES",
  "DEMO",
  "TROPHY",
  "PANEL",
  "FINALIST",
  "SCORE",
];
const MOST = 18;
/** Cards a line can carry before it gives way. */
const LIMIT = 11;
const EVERY = 0.27;
const STRAIN_S = 0.95;

interface Card extends Body {
  text: string;
  w: number;
  solid: boolean;
}

/** Prizes pile up on the line you draw, until it cannot carry them. */
export class Shelf extends Sketch {
  private world = new World(1500, 0.3, 6);
  private flat = new Map<Line, number[]>();
  private left = 0;
  private next = 0;
  private since = 0;
  private sag = 0;
  private strain = 0;
  private broken: Letter[] = [];
  private pause = 0;

  protected get thread(): string {
    return "ANOTHER LINE ON A CV ";
  }
  protected get kept(): boolean {
    return false;
  }

  protected restart(): void {
    this.world.bodies = [];
    this.flat.clear();
    this.left = 0;
    this.sag = 0;
    this.strain = 0;
    this.pause = 0;
    this.broken = [];
  }

  protected drawn(line: Line): void {
    if (line.letters.length < 5) return;
    this.flat.set(line, line.pts.slice());
    this.left = Math.max(this.left, MOST - this.world.bodies.length);
    this.next = 0.15;
    this.since = 0;
  }

  protected demo(): Move[] {
    const { w, h } = this;
    return [
      {
        seconds: 1.1,
        path: Array.from({ length: 9 }, (_, i) => [
          w * (0.17 + (0.66 * i) / 8),
          h * (0.6 + Math.sin(i * 0.9) * 0.008),
        ]),
      },
    ];
  }

  private drop1(): void {
    let from = this.w;
    let to = 0;
    for (const { pts } of this.lines) {
      for (let i = 0; i < pts.length; i += 2) {
        from = Math.min(from, pts[i]);
        to = Math.max(to, pts[i]);
      }
    }
    const text = PRIZES[(MOST - this.left) % PRIZES.length];
    const w = text.length * this.size * 0.64 + this.size * 1.3;
    const r = this.size * 0.92;
    const x = from + (to - from) * (0.12 + 0.76 * Math.random());
    const card: Card = Object.assign(
      body(x, -30, r, w - r * 2, (Math.random() - 0.5) * 0.9),
      { text, w, solid: this.left % 4 === 0 }
    );
    this.world.bodies.push(card);
    this.left--;
  }

  protected play(dt: number): boolean {
    const { world } = this;
    if (this.pause > 0) {
      this.pause -= dt;
      if (this.pause <= 0) {
        this.say("IS THERE A REAL PROBLEM UNDERNEATH IT?", this.h * 0.5, this.broken);
      }
    }
    if (this.left > 0 && this.lines.length > 0) {
      this.next -= dt;
      if (this.next <= 0) {
        this.next = EVERY;
        this.drop1();
      }
    } else this.since += dt;

    const fastest = world.step(dt, this.lines);
    const before = world.bodies.length;
    world.bodies = world.bodies.filter(({ ay }) => ay < this.h + 60);
    if (world.bodies.length === 0 && before === 0 && this.pause <= 0) {
      return this.left > 0 && this.lines.length > 0;
    }

    const held = world.bodies.filter(({ speed, ay }) => speed < 90 && ay > 0).length;
    const wanted = Math.min(1.4, held / LIMIT);
    if (this.lines.length > 0) {
      this.sag += (wanted - this.sag) * Math.min(1, dt * 6);
      this.bend(this.strain > 0 ? (Math.random() - 0.5) * 3 : 0);
      const full = held >= LIMIT || (this.left === 0 && this.since > 2.4 && held > 0);
      if (full || this.strain > 0) this.strain += dt;
      if (this.strain > STRAIN_S) this.snap();
      if (this.left === 0 && held === 0 && fastest < 5) this.snap();
    }
    return true;
  }

  /** The line bows under the weight. */
  private bend(shake: number): void {
    for (const line of this.lines) {
      const flat = this.flat.get(line);
      if (!flat || flat.length !== line.pts.length) continue;
      const last = flat.length - 2;
      const depth = this.sag * this.h * 0.05;
      for (let i = 0; i < flat.length; i += 2) {
        const lean = Math.sin((i / last) * Math.PI);
        const y = flat[i + 1] + lean * (depth + shake);
        line.pts[i + 1] = y;
      }
      const { letters } = line;
      letters.forEach((letter, i) => {
        const f = (i + 0.5) / letters.length;
        const at = Math.min(last, Math.round((f * last) / 2) * 2);
        letter.y = line.pts[at + 1];
      });
    }
  }

  private snap(): void {
    this.broken = this.breakLines();
    this.flat.clear();
    this.strain = 0;
    this.left = 0;
    this.pause = 0.75;
    const middle = this.broken[this.broken.length >> 1];
    if (middle) this.ripple(middle.x, middle.y, 1.3);
    for (const card of this.world.bodies) {
      card.pax += (Math.random() - 0.5) * 3;
      card.pby += Math.random() * 2;
    }
  }

  protected paintUnder(): void {
    this.ctx.strokeStyle = ink();
    for (const card of this.world.bodies as Card[]) {
      const x = (card.ax + card.bx) / 2;
      const y = (card.ay + card.by) / 2;
      const angle = Math.atan2(card.by - card.ay, card.bx - card.ax);
      this.card(card.text, x, y, card.w, card.r * 2, angle, card.solid);
    }
  }
}
