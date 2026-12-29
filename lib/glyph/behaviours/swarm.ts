import { mono } from "../../theme";
import { BASELINE, PRINTED, mix, type Spot } from "./card";

export interface Mark {
  char: string;
  x: number;
  y: number;
  /** Seconds after the card is entered before this letter sets off. */
  at: number;
  alpha: number;
  bold?: boolean;
}

const K = 130;
const C = 21;

/** Letters that leave a few printed lines, settle somewhere else and can go home again. */
export class Swarm {
  marks: Mark[] = [];
  private homes: Spot[] = [];
  private x = new Float32Array(0);
  private y = new Float32Array(0);
  private vx = new Float32Array(0);
  private vy = new Float32Array(0);
  private alpha = new Float32Array(0);

  begin(marks: Mark[], homes: Spot[]): void {
    const n = marks.length;
    this.marks = marks;
    this.homes = homes;
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.vx = new Float32Array(n);
    this.vy = new Float32Array(n);
    this.alpha = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const home = homes[i % homes.length];
      this.x[i] = home.x;
      this.y[i] = home.y;
      this.alpha[i] = i < homes.length ? PRINTED : 0;
    }
  }

  depart(): void {
    this.vx.fill(0);
    this.vy.fill(0);
  }

  /** Moves every letter towards its mark, pushed `push` pixels away from the hand at (px, py). */
  step(
    dt: number,
    clock: number,
    hand: { x: number; y: number; reach: number; push: number } | null
  ): boolean {
    let quiet = true;
    for (let i = 0; i < this.marks.length; i++) {
      const mark = this.marks[i];
      if (clock < mark.at) {
        quiet = false;
        continue;
      }
      let tx = mark.x;
      let ty = mark.y;
      if (hand) {
        const dx = tx - hand.x;
        const dy = ty - hand.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < hand.reach) {
          const out = ((1 - d / hand.reach) * hand.push) / d;
          tx += dx * out;
          ty += dy * out;
        }
      }
      this.vx[i] += ((tx - this.x[i]) * K - this.vx[i] * C) * dt;
      this.vy[i] += ((ty - this.y[i]) * K - this.vy[i] * C) * dt;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      this.alpha[i] += (mark.alpha - this.alpha[i]) * Math.min(1, dt * 9);
      if (
        Math.abs(tx - this.x[i]) + Math.abs(ty - this.y[i]) > 0.3 ||
        Math.abs(this.vx[i]) + Math.abs(this.vy[i]) > 4 ||
        Math.abs(mark.alpha - this.alpha[i]) > 0.02
      ) {
        quiet = false;
      }
    }
    return quiet;
  }

  draw(ctx: CanvasRenderingContext2D, size: number, clock: number, out: number): void {
    const { homes, marks } = this;
    const family = mono();
    for (const bold of [false, true]) {
      ctx.font = `${bold ? 600 : 500} ${size}px ${family}`;
      for (let i = 0; i < marks.length; i++) {
        const mark = marks[i];
        if (Boolean(mark.bold) !== bold) continue;
        const own = i < homes.length;
        const home = homes[i % homes.length];
        const alpha = mix(
          this.alpha[i],
          own ? PRINTED : 0,
          own ? out : Math.min(1, out * 1.6)
        );
        if (alpha < 0.02) continue;
        ctx.globalAlpha = alpha;
        ctx.fillText(
          own && (clock < mark.at || out > 0.5) ? home.char : mark.char,
          mix(this.x[i], home.x, out),
          mix(this.y[i], home.y, out) + size * BASELINE
        );
      }
    }
    ctx.globalAlpha = 1;
  }
}
