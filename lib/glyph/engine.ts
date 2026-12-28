import { getAtlas, glyphForDepth, type GlyphAtlas } from "./atlas";
import { easeAlphaStep, springStep } from "./integrator";
import { drawParticles } from "./renderer";
import {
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
import { createLoop } from "./ticker";

export interface EngineOptions {
  getRevealElements: () => HTMLElement[];
  getHeroElements: () => HTMLElement[];
  onPhase?: (phase: Phase) => void;
  reducedMotion?: boolean;
  skipIntro?: boolean;
}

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

    this.atlas = getAtlas(mono, fg, this.dpr);

    this.enterPhase(this.opts.skipIntro ? "idle" : "loading");
    this.canvas.style.visibility = "visible";
    this.loop.wake();

    this.resizeObserver = new ResizeObserver(() => this.measure());
    this.resizeObserver.observe(document.documentElement);
  }

  destroy(): void {
    this.destroyed = true;
    this.loop.sleep();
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

    if (this.mode === "intro") {
      this.p.count = this.budget;
      for (let i = 0; i < this.p.count; i++) this.p.u[i] = i / this.p.count;
    }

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
            p.tx[i] = this.w / 2;
            p.ty[i] = this.h / 2;
          }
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

  skip(): boolean {
    if (this.phase !== "field") return false;
    if (this.clock - this.phaseStart < FIELD_MIN_DWELL) return false;
    this.enterPhase("collapse");
    return true;
  }

  enterHero(): void {
    if (this.mode === "intro" || this.destroyed) return;
    this.mode = "hero";
    this.heroActive = true;
    this.canvas.style.visibility = "visible";
    this.loop.wake();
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

  private tick = (now: number, dt: number): void => {
    if (this.destroyed || !this.atlas) return;
    this.clock = now;

    if (this.mode === "intro") this.updateIntro(dt);
    else if (this.mode === "hero" || this.heroActive) this.updateHero(dt);
    else if (this.p.count === 0) {
      // Nothing left to draw. Hide the full-screen layer and sleep until the next hover.
      this.ctx.clearRect(0, 0, this.w, this.h);
      this.canvas.style.visibility = "hidden";
      this.loop.sleep();
      return;
    }

    this.draw();
  };

  private loop = createLoop(this.tick);

  private updateIntro(dt: number): void {
    const p = this.p;
    const t = this.clock - this.phaseStart;
    const reduce = this.opts.reducedMotion ?? false;

    switch (this.phase) {
      case "loading": {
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
        for (let i = 0; i < p.count; i++) p.rot[i] *= Math.pow(0.001, dt);
        if (t >= PHASES.wordmark) this.enterPhase("reveal");
        break;
      }

      case "reveal": {
        this.integrate(dt, SPRINGS.reveal.k, SPRINGS.reveal.c);
        const k = t / PHASES.reveal;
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

      if (this.pointerLive && this.heroActive) {
        const dx = p.hx[i] - this.pointerX;
        const dy = p.hy[i] - this.pointerY;
        const d2 = dx * dx + dy * dy;
        if (d2 < r2) {
          const d = Math.sqrt(d2) || 0.001;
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

      if (rippleT >= 0 && rippleT < 2 && p.hit[i] === 0) {
        const dx = p.hx[i] - this.rippleX;
        const dy = p.hy[i] - this.rippleY;
        const d = Math.sqrt(dx * dx + dy * dy) || 0.001;
        if (rippleT > d / HERO.waveSpeed) {
          p.hit[i] = 1;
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

  private integrate(dt: number, k: number, c: number): void {
    springStep(this.p, dt, k, c);
  }

  private easeAlpha(dt: number, rate: number): void {
    easeAlphaStep(this.p, dt, rate);
  }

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

  private draw(): void {
    const { ctx, p, atlas } = this;
    if (!atlas) return;
    ctx.clearRect(0, 0, this.w, this.h);
    drawParticles(ctx, atlas, p);
  }
}
