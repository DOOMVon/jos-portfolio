import { ink, paper } from "../../theme";
import { drawFigure } from "../figure";
import { clamp, Sketch, type Line, type Move } from "../sketch";
import { GOAL, readSteps, saveSteps } from "../steps";

const GRAVITY = 1500;
/** Times he comes around before he waits for you. */
const LAPS = 3;

type Mood = "run" | "stand" | "air";
type Point = [number, number];

/** Someone who runs along whatever you draw. */
export class Walk extends Sketch {
  private ground: Line[] = [];
  private x = 0;
  private y = 0;
  private vx = 0;
  private vy = 0;
  private mood: Mood = "run";
  private phase = 0;
  private stood = 0;
  private laps = 0;
  private lean = 0;
  private steps = readSteps();

  protected get thread(): string {
    return "KEEP MOVING ";
  }

  private get tall(): number {
    return clamp(this.w * 0.17, 56, 88);
  }
  private get pace(): number {
    return this.w * 0.36;
  }

  protected arrange(): void {
    const { w, h } = this;
    const piece = (from: number, to: number): Line => {
      const pts: number[] = [];
      for (let x = from; x <= to; x += 5) pts.push(x, h * 0.72);
      return { pts, letters: [], back: false, ghost: true };
    };
    this.ground = [piece(-30, w * 0.33), piece(w * 0.67, w + 30)];
  }

  protected restart(): void {
    this.x = -this.w * 0.06;
    this.y = this.h * 0.72 - 7;
    this.vx = this.vy = 0;
    this.mood = "run";
    this.stood = 0;
    this.laps = 0;
  }

  protected demo(): Move[] {
    const { w, h } = this;
    const path: Point[] = Array.from({ length: 13 }, (_, i) => {
      const t = i / 12;
      return [w * (0.3 + 0.4 * t), h * (0.715 - Math.sin(t * Math.PI) * 0.15)];
    });
    return [{ seconds: 1.2, path }];
  }

  protected drawn(): void {
    this.laps = 0;
    this.stood = 0;
  }

  /** The heights he could stand at here, from the top down. */
  private floors(x: number): number[] {
    const found: number[] = [];
    for (const { pts } of [...this.ground, ...this.lines]) {
      for (let i = 0; i + 3 < pts.length; i += 2) {
        const x0 = pts[i];
        const x1 = pts[i + 2];
        if (x0 === x1 || x < Math.min(x0, x1) || x > Math.max(x0, x1)) continue;
        const slope = (pts[i + 3] - pts[i + 1]) / (x1 - x0);
        if (Math.abs(slope) > 2.6) continue;
        found.push(pts[i + 1] + slope * (x - x0) - 7);
      }
    }
    return found.sort((a, b) => a - b);
  }

  private footing(x: number, y: number, up: number, down: number): number | null {
    return this.floors(x).find((floor) => floor > y - up && floor < y + down) ?? null;
  }

  protected play(dt: number): boolean {
    const { w, h, pace } = this;
    if (this.mood === "air") {
      this.vy += GRAVITY * dt;
      const before = this.y;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.phase += dt * 5;
      if (this.vy > 0) {
        const floor = this.floors(this.x).find(
          (f) => f >= before - 3 && f <= this.y + 3
        );
        if (floor !== undefined) {
          this.y = floor;
          this.mood = "run";
          this.ripple(this.x, floor, clamp(this.vy / 1100, 0.15, 0.8));
        }
      }
      if (this.y > h + this.tall) {
        // Out at the bottom, back in from the top.
        this.x = w * 0.14;
        this.y = -this.tall * 0.2;
        this.vx = pace * 0.3;
        this.vy = 0;
      }
      return true;
    }

    if (this.mood === "stand") {
      this.stood += dt;
      this.lean += (1 - this.lean) * Math.min(1, dt * 6);
      if (this.laps < LAPS && this.go()) return true;
      return this.stood < 1.6;
    }

    this.lean *= Math.max(0, 1 - dt * 8);
    const ahead = this.x + pace * dt;
    const floor = this.footing(ahead, this.y, 24 + pace * dt * 2, 26 + pace * dt * 2);
    if (floor === null) {
      if (ahead < w + 20 && !this.jump()) {
        this.mood = "stand";
        this.stood = 0;
      }
    } else {
      const slope = clamp((floor - this.y) / Math.max(0.5, pace * dt), -1.4, 1.4);
      this.x += (pace * dt) / Math.hypot(1, slope * 0.8);
      const settled = this.footing(this.x, this.y, 30, 32) ?? floor;
      this.y += (settled - this.y) * Math.min(1, dt * 30);
      this.vx = pace;
      const before = Math.floor(this.phase / Math.PI);
      this.phase += dt * 13;
      if (Math.floor(this.phase / Math.PI) !== before && !this.showing) {
        this.steps = Math.min(GOAL, this.steps + 1);
      }
    }
    if (this.x > w + 24) {
      this.x = -24;
      this.y = this.footing(0, h * 0.5, h * 0.5, h * 0.5) ?? h * 0.72 - 7;
      this.laps++;
      saveSteps(this.steps);
      if (this.showing) this.stopShow();
    }
    if (this.laps >= LAPS && this.x > w * 0.16) {
      this.mood = "stand";
      this.stood = 0;
    }
    return true;
  }

  /** Starts again once there is somewhere to go. */
  private go(): boolean {
    if (this.footing(this.x + 9, this.y, 30, 30) !== null) {
      this.mood = "run";
      return true;
    }
    return this.stood > 0.25 && this.jump();
  }

  private jump(): boolean {
    const { x, y, w } = this;
    for (let far = 14; far < w * 0.24; far += 7) {
      const to = this.floors(x + far).find((f) => f > y - w * 0.17 && f < y + w * 0.5);
      if (to === undefined) continue;
      const time = 0.2 + far / (w * 0.75) + Math.max(0, y - to) / 520;
      this.vx = (far + 6) / time;
      this.vy = (to - y) / time - (GRAVITY * time) / 2;
      this.mood = "air";
      return true;
    }
    return false;
  }

  protected paintUnder(): void {
    const { ctx, size } = this;
    ctx.fillStyle = ink();
    const step = size * 0.68;
    const text = this.thread;
    for (const { pts } of this.ground) {
      const y = pts[1];
      let i = 0;
      for (let x = pts[0] + step; x < pts[pts.length - 2]; x += step, i++) {
        this.stamp(text[i % text.length], x, y, size);
      }
    }
    this.word(
      `${this.steps.toLocaleString("en-US")} OF 6,000 STEPS`,
      this.w / 2,
      this.h * 0.86,
      size
    );
  }

  protected paintOver(): void {
    const { ctx, x, y, tall, mood, phase, stood, lean } = this;
    ctx.globalAlpha = 1;
    drawFigure(ctx, { x, y, tall, mood, phase, stood, lean }, ink(), paper());
  }
}
