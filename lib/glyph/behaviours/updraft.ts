import { glyphForDepth } from "../atlas";
import { easeAlphaStep } from "../integrator";
import { sampleElements } from "../targets/textMask";
import type { GlyphBehaviour, GlyphSurface } from "../surface";

const LIFE = 1500;
const RATE = 150;
const REACH = 260;
const RUPTURE_MS = 900;
const HOLD_MS = 260;
const BUILD_MS = 1150;

export class UpdraftBehaviour implements GlyphBehaviour {
  source: (() => HTMLElement[]) | null = null;
  origin: (() => { x: number; y: number }) | null = null;

  private points: {
    x: Float32Array;
    y: Float32Array;
    ny: Float32Array;
    nx: Float32Array;
    count: number;
  } | null = null;
  private debt = 0;
  private cursor = 0;
  private alive = 0;
  private born: Float32Array | null = null;
  private hot = false;
  private gain = 0;

  /*
    The fragments the dissolve throws off are the same ones the build brings back:
    at `hold` they are handed a target on the letterforms, and at `build` they fly to it.
  */
  private stage: "idle" | "dissolve" | "hold" | "build" = "idle";
  private stageAt = -1;
  private aim: Int32Array | null = null;
  ruptureProgress = 0;

  enter(): void {
    this.hot = true;
  }

  leave(): void {
    this.hot = false;
  }

  rupture(now: number): void {
    if (this.stage !== "idle") return;
    this.stage = "dissolve";
    this.stageAt = now;
  }

  isActive(): boolean {
    return this.alive > 0 || this.hot || this.stage !== "idle";
  }

  layout(s: GlyphSurface): void {
    if (!this.born || this.born.length !== s.p.capacity) {
      this.born = new Float32Array(s.p.capacity);
    }
    s.p.count = s.p.capacity;
    for (let i = 0; i < s.p.count; i++) s.p.alpha[i] = 0;
    this.points = null;
  }

  private ensurePoints(s: GlyphSurface): void {
    if (this.points || !this.source) return;
    const els = this.source();
    if (els.length === 0) return;
    const sample = sampleElements(els, 900);
    if (sample.count === 0) return;

    const o = this.origin?.() ?? { x: 0, y: 0 };
    const x = new Float32Array(sample.count);
    const y = new Float32Array(sample.count);

    let top = Infinity;
    let bottom = -Infinity;
    let left = Infinity;
    let right = -Infinity;
    for (let i = 0; i < sample.count; i++) {
      x[i] = sample.x[i] - o.x;
      y[i] = sample.y[i] - o.y;
      if (y[i] < top) top = y[i];
      if (y[i] > bottom) bottom = y[i];
      if (x[i] < left) left = x[i];
      if (x[i] > right) right = x[i];
    }

    // Normalised against the ink's own bounds, so the dissolve starts at the
    const hSpan = bottom - top || 1;
    const wSpan = (right - left) / 2 || 1;
    const midX = (left + right) / 2;
    const ny = new Float32Array(sample.count);
    const nx = new Float32Array(sample.count);
    for (let i = 0; i < sample.count; i++) {
      ny[i] = (y[i] - top) / hSpan;
      nx[i] = (x[i] - midX) / wSpan;
    }

    this.points = { x, y, ny, nx, count: sample.count };
  }

  invalidate(): void {
    this.points = null;
  }

  update(s: GlyphSurface, dt: number, now: number): void {
    const p = s.p;
    if (!this.born) this.layout(s);
    const born = this.born!;
    this.ensurePoints(s);

    const target = this.hot ? 1 : 0;
    this.gain += (target - this.gain) * Math.min(1, dt * (this.hot ? 7 : 2.6));

    let front = -1;
    let build = -1;
    const pts0 = this.points;

    if (this.stage === "dissolve") {
      const age = now - this.stageAt;
      front = Math.min(1, age / RUPTURE_MS);
      this.ruptureProgress = front;
      if (age >= RUPTURE_MS) {
        this.stage = "hold";
        this.stageAt = now;
      }
    } else if (this.stage === "hold") {
      front = 1;
      this.ruptureProgress = 1;
      if (now - this.stageAt >= HOLD_MS) {
        this.stage = "build";
        this.stageAt = now;
        if (pts0) {
          if (!this.aim || this.aim.length !== p.capacity) {
            this.aim = new Int32Array(p.capacity);
          }
          for (let i = 0; i < p.capacity; i++) {
            this.aim[i] = (Math.random() * pts0.count) | 0;
          }
        }
      }
    } else if (this.stage === "build") {
      build = Math.min(1, (now - this.stageAt) / BUILD_MS);
      this.ruptureProgress = 1 - build;
      if (build >= 1) {
        this.stage = "idle";
        this.stageAt = -1;
        this.ruptureProgress = 0;
        build = -1;
      }
    }

    if (build >= 0 && pts0 && this.aim) {
      const k = 1 - Math.pow(1 - build, 3);
      for (let i = 0; i < p.count; i++) {
        if (p.alpha[i] <= 0.004 && p.targetAlpha[i] <= 0) continue;
        const t = this.aim[i];
        const tx = pts0.x[t];
        const ty = pts0.y[t];
        // Critically damped pull, stiffening as the build progresses.
        const stiff = 26 + k * 90;
        p.vx[i] += (tx - p.x[i]) * stiff * dt;
        p.vy[i] += (ty - p.y[i]) * stiff * dt;
        p.vx[i] *= Math.pow(0.02, dt);
        p.vy[i] *= Math.pow(0.02, dt);
        p.targetAlpha[i] = build > pts0.ny[t] + 0.06 ? 0 : 0.75;
      }
    }

    const pts = this.points;
    if (pts && s.atlas && (this.gain > 0.01 || front >= 0)) {
      const intensity = front >= 0 ? 1 : this.gain;
      this.debt += RATE * (front >= 0 ? 4.2 : 1) * intensity * dt;
      const emit = Math.floor(this.debt);
      this.debt -= emit;

      for (let n = 0; n < emit; n++) {
        let k = (Math.random() * pts.count) | 0;

        if (front >= 0) {
          let attempt = 0;
          while (attempt < 6 && pts.ny[k] > front) {
            k = (Math.random() * pts.count) | 0;
            attempt++;
          }
          if (pts.ny[k] > front) continue;
        } else if (s.pointerInside) {
          let best = k;
          let bestD = Infinity;
          for (let a = 0; a < 3; a++) {
            const c = (Math.random() * pts.count) | 0;
            const d = Math.abs(pts.x[c] - s.px);
            if (d < bestD) {
              bestD = d;
              best = c;
            }
          }
          if (bestD > REACH && Math.random() > 0.25) continue;
          k = best;
        }

        const i = this.cursor;
        this.cursor = (this.cursor + 1) % p.capacity;

        p.x[i] = pts.x[k] + (Math.random() - 0.5) * 10;
        p.y[i] = pts.y[k] + (Math.random() - 0.5) * 6;

        if (front >= 0) {
          const lead = 1 - Math.min(1, front - pts.ny[k]);
          p.vx[i] = pts.nx[k] * 150 + (Math.random() - 0.5) * 70;
          p.vy[i] = -(140 + lead * 320 + Math.random() * 120);
        } else {
          p.vx[i] = (Math.random() - 0.5) * 90;
          p.vy[i] = -(40 + Math.random() * 190);
        }
        p.rot[i] = 0;
        p.vrot[i] = (Math.random() - 0.5) * 2.4;
        p.scale[i] = 0.24 + Math.random() * 0.2;
        p.alpha[i] = 0;
        p.targetAlpha[i] = 0.3 + Math.random() * 0.55;
        p.depth[i] = 0.2 + Math.random() * 0.55;
        p.glyph[i] = glyphForDepth(s.atlas, p.depth[i], Math.random());
        born[i] = now;
      }
    }

    let alive = 0;
    for (let i = 0; i < p.count; i++) {
      if (p.alpha[i] <= 0.004 && p.targetAlpha[i] <= 0) continue;

      const age = (now - born[i]) / (build >= 0 ? LIFE * 4 : LIFE);
      if (age >= 1) {
        p.targetAlpha[i] = 0;
        p.alpha[i] = 0;
        continue;
      }

      p.x[i] += p.vx[i] * dt;
      p.y[i] += p.vy[i] * dt;
      p.rot[i] += p.vrot[i] * dt;

      if (build < 0) {
        p.vx[i] *= Math.pow(0.25, dt);
        p.vy[i] *= Math.pow(0.55, dt);
        p.targetAlpha[i] *= Math.pow(0.35, dt);
      }
      alive++;
    }

    easeAlphaStep(p, dt, 13);
    this.alive = alive;
  }
}
