import { buildAtlas, glyphForDepth, type GlyphAtlas } from "./atlas";
import {
  ATLAS_FONT_PX,
  DENSITY,
  FIELD_MIN_DWELL,
  HERO,
  LOADING_FORM_RATIO,
  MAX_DPR,
  PHASES,
  SPRINGS,
  type Phase,
} from "./config";
import { createParticles, resetMotion, type ParticleBuffer } from "./particles";
import { assignBandTargets, bandAlpha } from "./targets/band";
import { applyFieldTargets } from "./targets/field";
import { seedCollapse, stepGravity } from "./targets/physics";
import { sampleElements, sampleText } from "./targets/textMask";
import { subscribe } from "./ticker";

export interface EngineOptions {
  /** Live DOM nodes the particles resolve into at the end of the intro. */
  getRevealElements: () => HTMLElement[];
  /** Live DOM nodes the hero decomposes from on hover. */
  getHeroElements: () => HTMLElement[];
  onPhase?: (phase: Phase) => void;
  reducedMotion?: boolean;
  /** Returning visitor in the same session: mount straight into idle. */
  skipIntro?: boolean;
}

const BASE_SIZE = ATLAS_FONT_PX * 1.4;

/**
 * The glyph engine.
 *
 * Four intro phases and a hero interaction mode, all driven by one particle
 * buffer. A particle that starts life as a dash in the loading band is the
 * same particle that becomes part of the O in PORTFOLIO and then dissolves
 * into the hero. Nothing is created or destroyed between phases, which is the
 * whole reason the sequence reads as a single continuous event.
 *
 * Holds zero React state and triggers zero re-renders. React mounts it and
 * hands it DOM rects; everything else is typed arrays and one shared rAF.
 */
export class GlyphEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private opts: EngineOptions;

  private p: ParticleBuffer;
  private atlas: GlyphAtlas | null = null;

  private w = 0;
  private h = 0;
  private dpr = 1;
  private margin = 24;
  private budget = 0;
  /** Particles the current phase actually needs. The rest are parked. */
  private used = 0;

  private phase: Phase = "loading";
  private phaseStart = 0;
  private clock = 0;

  private mode: "intro" | "hero" | "off" = "intro";
  private heroActive = false;
  private pointerX = -9999;
  private pointerY = -9999;
  private pointerLive = false;
  private rippleX = 0;
  private rippleY = 0;
  private rippleAt = -1;

  private unsubscribe: (() => void) | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;

  constructor(canvas: HTMLCanvasElement, opts: EngineOptions) {
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) throw new Error("2D context unavailable");

    this.canvas = canvas;
    this.ctx = ctx;
    this.opts = opts;
    this.p = createParticles(DENSITY.desktop);
  }

  // ---------------------------------------------------------------- lifecycle

  start(): void {
    this.measure();

    const fg =
      getComputedStyle(document.documentElement)
        .getPropertyValue("--fg")
        .trim() || "#f5f5f0";
    const mono =
      getComputedStyle(document.documentElement)
        .getPropertyValue("--font-utility")
        .trim() || "monospace";

    this.atlas = buildAtlas(mono, fg, this.dpr);

    this.enterPhase(this.opts.skipIntro ? "idle" : "loading");
    this.unsubscribe = subscribe(this.tick);

    this.resizeObserver = new ResizeObserver(() => this.measure());
    this.resizeObserver.observe(document.documentElement);
  }

  destroy(): void {
    this.destroyed = true;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.atlas = null;
  }

  private measure(): void {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);

    this.canvas.width = Math.floor(this.w * this.dpr);
    this.canvas.height = Math.floor(this.h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.margin = Math.max(20, Math.min(56, this.w * 0.04));

    this.budget = Math.min(
      this.p.capacity,
      this.w < 640 ? DENSITY.mobile : this.w < 1024 ? DENSITY.tablet : DENSITY.desktop
    );

    // Only the intro owns the full budget. In idle the buffer is empty, and in
    // hero mode the count is whatever the quote's ink sampled to.
    if (this.mode === "intro") {
      this.p.count = this.budget;
      for (let i = 0; i < this.p.count; i++) this.p.u[i] = i / this.p.count;
    }

    // A resize mid-intro re-derives the current phase's targets rather than
    // letting particles seek stale positions.
    if (this.phase === "loading") {
      assignBandTargets(this.p, this.w, this.h, this.margin);
    } else if (this.phase === "wordmark") {
      this.assignWordmark();
    } else if (this.phase === "reveal") {
      this.assignReveal();
    } else if (this.heroActive) {
      this.assignHero();
    }
  }

  // ------------------------------------------------------------------- phases

  private enterPhase(phase: Phase): void {
    this.phase = phase;
    this.phaseStart = this.clock;
    this.opts.onPhase?.(phase);

    const p = this.p;

    switch (phase) {
      case "loading": {
        this.mode = "intro";
        p.count = this.budget;
        for (let i = 0; i < p.count; i++) p.u[i] = i / p.count;
        this.used = assignBandTargets(p, this.w, this.h, this.margin);
        resetMotion(p);
        for (let i = 0; i < p.count; i++) {
          if (i >= this.used) {
            // Not needed by the block. Park it inside the composition so it
            // has no distance to travel when the field claims it.
            p.tx[i] = this.w / 2;
            p.ty[i] = this.h / 2;
          }
          // Start slightly left of target so the block slides into place as
          // the wavefront lights it, rather than simply fading up.
          p.x[i] = p.tx[i] - 14 - p.seed[i] * 10;
          p.y[i] = p.ty[i];
          p.alpha[i] = 0;
          p.targetAlpha[i] = i < this.used ? 1 : 0;
          p.glyph[i] = this.pickGlyph(p.depth[i], p.seed[i]);
        }
        break;
      }

      case "field":
        this.mode = "intro";
        this.used = p.count;
        // Re-key u across the whole buffer: the block only used part of it.
        for (let i = 0; i < p.count; i++) p.u[i] = i / p.count;
        break;

      case "collapse":
        resetMotion(p);
        seedCollapse(p, this.w);
        break;

      case "wordmark":
        resetMotion(p);
        this.assignWordmark();
        for (let i = 0; i < p.count; i++) {
          p.depth[i] = 0.42 + p.seed[i] * 0.45;
          p.glyph[i] = this.pickGlyph(p.depth[i], p.seed[i]);
        }
        break;

      case "reveal":
        this.assignReveal();
        break;

      case "idle":
        this.mode = "off";
        p.count = 0;
        break;
    }
  }

  private assignWordmark(): void {
    const mono =
      getComputedStyle(document.documentElement)
        .getPropertyValue("--font-display")
        .trim() || "sans-serif";

    // Two lines rather than one: it doubles the ink area, which is what lets
    // the wordmark stay visibly built from individual characters instead of
    // packing them into a solid fill. It is also the only setting that works
    // at 390px without the type collapsing to nothing.
    const sample = sampleText({
      lines: ["JO\u2019S", "PORTFOLIO"],
      fontStack: mono,
      weight: 600,
      widthRatio: this.w < 640 ? 0.86 : 0.62,
      maxWidth: 1080,
      centerX: this.w / 2,
      centerY: this.h / 2,
      tracking: -0.035,
      lineHeight: 0.92,
    }, this.budget);
    this.applySample(sample, 0.38, 0.22);
  }

  private assignReveal(): void {
    const els = this.opts.getRevealElements();
    const sample = sampleElements(els, this.budget);
    if (sample.count === 0) return;
    this.applySample(sample, 0.34, 0.22);
  }

  private assignHero(): void {
    const sample = sampleElements(this.opts.getHeroElements(), this.budget);
    if (sample.count === 0) return;

    const p = this.p;
    p.count = Math.min(p.capacity, sample.count);
    this.used = p.count;
    for (let i = 0; i < p.count; i++) {
      p.hx[i] = sample.x[i];
      p.hy[i] = sample.y[i];
      p.tx[i] = sample.x[i];
      p.ty[i] = sample.y[i];
    }
  }

  /**
   * Point the buffer at a sampled mask. The grid decides how many particles
   * the shape needs, so any surplus is parked where it stands and faded out
   * rather than being crammed into the ink, which is what turned the wordmark
   * into a solid block before.
   */
  private applySample(
    sample: { x: Float32Array; y: Float32Array; count: number },
    scale: number,
    surplusScale: number
  ): void {
    const p = this.p;
    const n = Math.min(p.count, sample.count);
    this.used = n;

    for (let i = 0; i < n; i++) {
      p.tx[i] = sample.x[i];
      p.ty[i] = sample.y[i];
      p.hx[i] = sample.x[i];
      p.hy[i] = sample.y[i];
      p.targetAlpha[i] = 1;
      p.scale[i] = scale;
    }
    for (let i = n; i < p.count; i++) {
      p.tx[i] = p.x[i];
      p.ty[i] = p.y[i];
      p.targetAlpha[i] = 0;
      p.scale[i] = surplusScale;
    }
  }

  /** Click during the field phase jumps straight to the collapse. */
  skip(): boolean {
    if (this.phase !== "field") return false;
    if (this.clock - this.phaseStart < FIELD_MIN_DWELL) return false;
    this.enterPhase("collapse");
    return true;
  }

  // --------------------------------------------------------------- hero input

  enterHero(): void {
    if (this.mode === "intro" || this.destroyed) return;
    this.mode = "hero";
    this.heroActive = true;
    this.assignHero();

    const p = this.p;
    for (let i = 0; i < p.count; i++) {
      p.x[i] = p.hx[i];
      p.y[i] = p.hy[i];
      p.vx[i] = 0;
      p.vy[i] = 0;
      p.rot[i] = 0;
      p.hit[i] = 0;
      p.alpha[i] = 0;
      p.targetAlpha[i] = 1;
      p.depth[i] = 0.2 + p.seed[i] * 0.5;
      p.scale[i] = 0.28 + p.seed[i] * 0.1;
      p.glyph[i] = this.pickGlyph(p.depth[i], p.seed[i]);
    }
  }

  exitHero(): void {
    if (!this.heroActive) return;
    this.heroActive = false;
    // Stay in hero mode until the fade-out completes; updateHero releases the
    // buffer once every particle is invisible.
    this.pointerLive = false;
    this.rippleAt = -1;
    const p = this.p;
    for (let i = 0; i < p.count; i++) p.targetAlpha[i] = 0;
  }

  pointer(x: number, y: number): void {
    this.pointerX = x;
    this.pointerY = y;
    this.pointerLive = true;
  }

  ripple(x: number, y: number): void {
    if (!this.heroActive) return;
    this.rippleX = x;
    this.rippleY = y;
    this.rippleAt = this.clock;
    this.p.hit.fill(0);
  }

  isHeroActive(): boolean {
    return this.heroActive;
  }

  // --------------------------------------------------------------------- loop

  private tick = (now: number, dt: number): void => {
    if (this.destroyed || !this.atlas) return;
    this.clock = now;

    if (this.mode === "intro") this.updateIntro(dt);
    else if (this.mode === "hero" || this.heroActive) this.updateHero(dt);
    else if (this.p.count === 0) {
      this.ctx.clearRect(0, 0, this.w, this.h);
      return;
    }

    this.draw();
  };

  private updateIntro(dt: number): void {
    const p = this.p;
    const t = this.clock - this.phaseStart;
    const reduce = this.opts.reducedMotion ?? false;

    switch (this.phase) {
      case "loading": {
        // The block forms over the first stretch of the phase, then holds.
        const progress = Math.min(1, t / (PHASES.loading * LOADING_FORM_RATIO));
        this.integrate(dt, SPRINGS.loading.k, SPRINGS.loading.c);
        for (let i = 0; i < p.count; i++) {
          p.alpha[i] = bandAlpha(p.u[i], progress) * p.targetAlpha[i];
        }
        if (t >= PHASES.loading) this.enterPhase("field");
        break;
      }

      case "field": {
        applyFieldTargets(p, this.w, this.h, this.clock / 1000);
        this.integrate(dt, SPRINGS.field.k, SPRINGS.field.c);
        this.easeAlpha(dt, 4);
        this.driftGlyphs(320);
        if (t >= PHASES.field) this.enterPhase("collapse");
        break;
      }

      case "collapse": {
        stepGravity(p, dt, this.h, reduce, t / 1000);
        this.easeAlpha(dt, 5);
        for (let i = 0; i < p.count; i++) {
          p.scale[i] += (0.34 - p.scale[i]) * Math.min(1, dt * 2.2);
        }
        if (t >= PHASES.collapse) this.enterPhase("wordmark");
        break;
      }

      case "wordmark": {
        this.integrate(dt, SPRINGS.wordmark.k, SPRINGS.wordmark.c);
        this.easeAlpha(dt, 6);
        // Tumble decays to upright as each glyph finds its place.
        for (let i = 0; i < p.count; i++) p.rot[i] *= Math.pow(0.001, dt);
        if (t >= PHASES.wordmark) this.enterPhase("reveal");
        break;
      }

      case "reveal": {
        this.integrate(dt, SPRINGS.reveal.k, SPRINGS.reveal.c);
        const k = t / PHASES.reveal;
        // Particles hold until they have landed, then dissolve over the final
        // 45% while the real DOM text fades up underneath them.
        // Hold at full opacity until the particles have actually seated on
        // the type. Fading while they are still in flight reads as a
        // dissolve of moving debris rather than as material arriving.
        const fade = Math.max(0, k < 0.62 ? 1 : 1 - (k - 0.62) / 0.32);
        const f = Math.min(1, dt * 10);
        for (let i = 0; i < p.count; i++) {
          const want = Math.min(p.targetAlpha[i], fade);
          p.alpha[i] += (want - p.alpha[i]) * f;
        }
        if (t >= PHASES.reveal) this.enterPhase("idle");
        break;
      }
    }
  }

  private updateHero(dt: number): void {
    const p = this.p;
    const r = HERO.radius;
    const r2 = r * r;
    const rippleT =
      this.rippleAt >= 0 ? (this.clock - this.rippleAt) / 1000 : -1;

    for (let i = 0; i < p.count; i++) {
      let tx = p.hx[i];
      let ty = p.hy[i];

      // --- cursor-local disturbance -------------------------------------
      if (this.pointerLive && this.heroActive) {
        const dx = p.hx[i] - this.pointerX;
        const dy = p.hy[i] - this.pointerY;
        const d2 = dx * dx + dy * dy;
        if (d2 < r2) {
          const d = Math.sqrt(d2) || 0.001;
          // smoothstep falloff: the zone has no hard edge, so the field looks
          // disturbed rather than masked.
          const n = 1 - d / r;
          const w = n * n * (3 - 2 * n);

          const push = w * HERO.displace;
          tx += (dx / d) * push + Math.sin(this.clock * 0.004 + p.seed[i] * 20) * w * 6;
          ty += (dy / d) * push + Math.cos(this.clock * 0.005 + p.seed[i] * 14) * w * 6;

          if (w > 0.14 && this.clock - p.lastSwap[i] > HERO.swapInterval) {
            p.lastSwap[i] = this.clock;
            p.glyph[i] = this.pickGlyph(0.25 + w * 0.6, Math.random());
          }
        }
      }

      // --- ripple --------------------------------------------------------
      if (rippleT >= 0 && rippleT < 2 && p.hit[i] === 0) {
        const dx = p.hx[i] - this.rippleX;
        const dy = p.hy[i] - this.rippleY;
        const d = Math.sqrt(dx * dx + dy * dy) || 0.001;
        if (rippleT > d / HERO.waveSpeed) {
          p.hit[i] = 1;
          // Impulse falls off with distance so the front stays legible as a
          // front rather than throwing the whole quote at once.
          const falloff = 1 / (1 + d / 260);
          p.vx[i] += (dx / d) * HERO.waveImpulse * falloff;
          p.vy[i] += (dy / d) * HERO.waveImpulse * falloff;
          p.vrot[i] += (p.seed[i] - 0.5) * 8 * falloff;
        }
      }

      p.tx[i] = tx;
      p.ty[i] = ty;
      p.rot[i] *= Math.pow(0.02, dt);
    }

    this.integrate(dt, SPRINGS.hero.k, SPRINGS.hero.c);
    this.easeAlpha(dt, 9);

    if (!this.heroActive) {
      let visible = false;
      for (let i = 0; i < p.count; i++) {
        if (p.alpha[i] > 0.01) {
          visible = true;
          break;
        }
      }
      if (!visible) {
        p.count = 0;
        this.mode = "off";
      }
    }
  }

  // ---------------------------------------------------------------- integrate

  /** Critically damped spring towards (tx, ty). No allocation. */
  private integrate(dt: number, k: number, c: number): void {
    const p = this.p;
    for (let i = 0; i < p.count; i++) {
      const ax = (p.tx[i] - p.x[i]) * k - p.vx[i] * c;
      const ay = (p.ty[i] - p.y[i]) * k - p.vy[i] * c;
      p.vx[i] += ax * dt;
      p.vy[i] += ay * dt;
      p.x[i] += p.vx[i] * dt;
      p.y[i] += p.vy[i] * dt;
    }
  }

  private easeAlpha(dt: number, rate: number): void {
    const p = this.p;
    const f = Math.min(1, dt * rate);
    for (let i = 0; i < p.count; i++) {
      p.alpha[i] += (p.targetAlpha[i] - p.alpha[i]) * f;
    }
  }

  /**
   * Slow, staggered glyph churn during the field phase. Each particle swaps on
   * its own schedule derived from its seed, so the field never flickers in
   * lockstep and never looks like Matrix rain.
   */
  private driftGlyphs(interval: number): void {
    const p = this.p;
    for (let i = 0; i < p.count; i++) {
      if (this.clock - p.lastSwap[i] > interval + p.seed[i] * 900) {
        p.lastSwap[i] = this.clock;
        p.glyph[i] = this.pickGlyph(p.depth[i], Math.random());
      }
    }
  }

  private pickGlyph(depth: number, random: number): number {
    return this.atlas ? glyphForDepth(this.atlas, depth, random) : 0;
  }

  // --------------------------------------------------------------------- draw

  private draw(): void {
    const { ctx, p, atlas } = this;
    if (!atlas) return;

    ctx.clearRect(0, 0, this.w, this.h);

    const cell = atlas.cell;
    const cols = atlas.cols;

    for (let i = 0; i < p.count; i++) {
      const a = p.alpha[i];
      if (a <= 0.008) continue;

      const g = p.glyph[i];
      const sx = (g % cols) * cell;
      const sy = ((g / cols) | 0) * cell;
      const size = BASE_SIZE * p.scale[i];
      const half = size / 2;

      ctx.globalAlpha = a > 1 ? 1 : a;

      const rot = p.rot[i];
      if (rot > 0.002 || rot < -0.002) {
        ctx.save();
        ctx.translate(p.x[i], p.y[i]);
        ctx.rotate(rot);
        ctx.drawImage(atlas.canvas, sx, sy, cell, cell, -half, -half, size, size);
        ctx.restore();
      } else {
        // The common case. Skipping the transform entirely costs nothing
        // outside the collapse phase, where rotation is the point.
        ctx.drawImage(
          atlas.canvas,
          sx,
          sy,
          cell,
          cell,
          p.x[i] - half,
          p.y[i] - half,
          size,
          size
        );
      }
    }

    ctx.globalAlpha = 1;
  }
}
