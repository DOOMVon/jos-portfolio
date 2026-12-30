import { ink, paper } from "../../theme";
import { clamp, Sketch, type Line, type Move } from "../sketch";

const KEY = "jo:steps:v1";
const GOAL = 6000;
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
    const { x, tall, mood, phase, lean } = this;
    const air = mood === "air";
    const still = mood === "stand";
    const leg = tall * 0.27;
    const arm = tall * 0.19;
    const wave = still ? Math.sin(this.stood * 13) * Math.exp(-this.stood * 2.2) : 0;
    const tilt = still ? 0.16 * lean + wave * 0.12 : air ? 0.2 : 0.24;

    const legs = [0, Math.PI].map((shift) => {
      if (still) return shift === 0 ? [0.12, 0.06] : [-0.16, 0.04];
      if (air) return shift === 0 ? [1, 0.9] : [-0.55, 0.7];
      const p = phase + shift;
      return [0.18 + Math.sin(p) * 0.82, 0.22 + Math.max(0, Math.sin(p + 2.1)) * 1.45];
    });
    const arms = [Math.PI, 0].map((shift) => {
      if (still) return shift === 0 ? [-1.2 + wave, 0.5] : [1.1 - wave, 0.5];
      if (air) return shift === 0 ? [-1.5, 0.5] : [1.7, 0.6];
      return [Math.sin(phase + shift) * 0.95, 1.25];
    });

    const reach = Math.max(
      ...legs.map(([hip, knee]) => leg * Math.cos(hip) + leg * Math.cos(hip - knee))
    );
    const hip: Point = [x, this.y - reach];
    const neck: Point = [
      hip[0] + Math.sin(tilt) * tall * 0.3,
      hip[1] - Math.cos(tilt) * tall * 0.3,
    ];
    const bone = ([px, py]: Point, angle: number, length: number): Point => [
      px + Math.sin(angle) * length,
      py + Math.cos(angle) * length,
    ];
    const limbs: Point[][] = [
      ...legs.map(([a, bend]) => {
        const knee = bone(hip, a, leg);
        const foot = bone(knee, a - bend, leg);
        return [hip, knee, foot, [foot[0] + tall * 0.075, foot[1] - 1] as Point];
      }),
      ...arms.map(([a, bend]) => {
        const elbow = bone(neck, a, arm);
        return [neck, elbow, bone(elbow, a + bend, arm)];
      }),
      [hip, neck],
    ];

    const { ctx } = this;
    ctx.globalAlpha = 1;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // A paper edge first, so he stays readable in front of a drawing.
    for (const [style, extra] of [
      [paper(), 5],
      [ink(), 0],
    ] as const) {
      ctx.strokeStyle = ctx.fillStyle = style;
      ctx.lineWidth = tall * 0.062 + extra;
      ctx.beginPath();
      for (const limb of limbs) {
        ctx.moveTo(...limb[0]);
        for (const point of limb.slice(1)) ctx.lineTo(...point);
      }
      ctx.stroke();
      const head: Point = [
        neck[0] + Math.sin(tilt) * tall * 0.13,
        neck[1] - Math.cos(tilt) * tall * 0.13,
      ];
      ctx.beginPath();
      ctx.arc(head[0], head[1], tall * 0.09 + extra / 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function readSteps(): number {
  try {
    return clamp(Number(window.localStorage.getItem(KEY)) || 0, 0, GOAL);
  } catch {
    return 0;
  }
}

function saveSteps(steps: number): void {
  try {
    window.localStorage.setItem(KEY, String(steps));
  } catch {
    // Counting still works until the page closes.
  }
}
