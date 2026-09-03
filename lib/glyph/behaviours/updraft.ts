import { glyphForDepth } from "../atlas";
import { easeAlphaStep } from "../integrator";
import { sampleElements } from "../targets/textMask";
import type { GlyphBehaviour, GlyphSurface } from "../surface";

/**
 * The current that rises off the headline.
 *
 * Characters are emitted from the headline's own ink -- sampled with the same
 * grid sampler the hero and the information overlay use -- and drift upward,
 * fading as they climb. They are the letterforms' material leaving the
 * letterforms, not a particle field that happens to sit nearby.
 *
 * The motion is deliberately rougher than the hero's. Each character carries
 * its own drift and its own vertical speed, so the column shears rather than
 * flowing evenly, and glyphs overlap and cut across one another on the way
 * up. Controlled, but not smooth: a liquid simulation would belong to a
 * different website.
 *
 * A click runs a dissolve: a wavefront descends from the top of the headline
 * and only the ink it has already passed is released. Each fragment leaves
 * along the same flow -- up, and outward from the centre in proportion to how
 * far out it started -- so the letterforms unravel in the direction they are
 * leaving rather than bursting apart.
 */

const LIFE = 1500;
/** Characters per second at full intensity. */
const RATE = 150;
/** Horizontal reach of the cursor's influence, px. */
const REACH = 260;
/** How long the dissolve wavefront takes to cross the headline, ms. */
const RUPTURE_MS = 900;
/** Pause at the scattered state before the field turns around, ms. */
const HOLD_MS = 260;
/** How long the reconstruction takes, ms. */
const BUILD_MS = 1150;

export class UpdraftBehaviour implements GlyphBehaviour {
  /** Live headline text nodes, in surface-local coordinates. */
  source: (() => HTMLElement[]) | null = null;
  /** Offset from viewport to surface coordinates. */
  origin: (() => { x: number; y: number }) | null = null;

  private points: {
    x: Float32Array;
    y: Float32Array;
    /** 0 at the top of the headline, 1 at the bottom. */
    ny: Float32Array;
    /** -1 at the left edge, 1 at the right. */
    nx: Float32Array;
    count: number;
  } | null = null;
  private debt = 0;
  private cursor = 0;
  private alive = 0;
  private born: Float32Array | null = null;
  private hot = false;
  private gain = 0;

  /**
   * Stage of the click interaction.
   *
   * The fragments the dissolve throws off are the same ones the build brings
   * back: at `hold` they are handed a target on the letterforms, and at
   * `build` they fly to it. That is what makes the loop read as one physical
   * event rather than a dissolve followed by an unrelated fade-in.
   */
  private stage: "idle" | "dissolve" | "hold" | "build" = "idle";
  private stageAt = -1;
  /** Target point index per particle during the build. */
  private aim: Int32Array | null = null;
  /** 0..1, how far the dissolve front has travelled. Read by the section. */
  ruptureProgress = 0;

  enter(): void {
    this.hot = true;
  }

  leave(): void {
    this.hot = false;
  }

  /** The headline breaking apart under a click. */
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

  /** Resample the headline's ink. Cheap enough to redo when it moves. */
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
    // highest point of the letterforms rather than at the element's box top.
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

    // Dissolve front: 0 at the top of the ink, 1 once it has crossed.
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
        // Hand every airborne character a place to return to.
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
      // The mask fills back from the top as the characters land.
      this.ruptureProgress = 1 - build;
      if (build >= 1) {
        this.stage = "idle";
        this.stageAt = -1;
        this.ruptureProgress = 0;
        build = -1;
      }
    }

    /*
      Reconstruction. Rather than emitting anything new, the characters still
      in the air are pulled onto the letterforms, and each one fades out only
      once the rebuilt type has reached its row -- so the field hands the
      shape back to the real text instead of both being visible at once.
    */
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
          /*
            Only ink the front has already reached may leave, and it leaves
            most heavily just behind the front. That is what makes the
            headline come apart from the top downward instead of all at once.
          */
          let attempt = 0;
          while (attempt < 6 && pts.ny[k] > front) {
            k = (Math.random() * pts.count) | 0;
            attempt++;
          }
          if (pts.ny[k] > front) continue;
        } else if (s.pointerInside) {
          // Bias emission toward the cursor so the current answers the
          // pointer instead of pouring off the whole line at once.
          let best = k;
          let bestD = Infinity;
          // Three candidates is enough to bias without the cost of a sort.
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
          /*
            One coherent flow rather than a radial burst: everything travels
            up, and outward in proportion to how far from centre it started,
            so the field shears along the letterforms' own structure. Ink
            nearer the front leaves fastest, which keeps the unravelling
            legible as a direction.
          */
          const lead = 1 - Math.min(1, front - pts.ny[k]);
          p.vx[i] = pts.nx[k] * 150 + (Math.random() - 0.5) * 70;
          p.vy[i] = -(140 + lead * 320 + Math.random() * 120);
        } else {
          // Rough, not laminar: wide spread in both speed and lateral drift
          // so the column shears and characters cut across each other.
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
        // Lateral drift bleeds off faster than the climb, so characters fan
        // out near the letterforms and straighten as they rise.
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
