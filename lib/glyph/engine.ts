import { getAtlas, goldAtlases, glyphForDepth, textGlyph, type GlyphAtlas } from "./atlas";
import { globeSpot, type Spot } from "./globe";
import { easeAlphaStep, springStep, warm } from "./integrator";
import type { HeaderHandle } from "../header";
import { drawParticles } from "./renderer";
import {
  ATLAS_FONT_PX,
  DENSITY,
  FIELD_MIN_DWELL,
  HERO,
  HOLD,
  KNOCK,
  LOADING_FORM_RATIO,
  MAX_DPR,
  PHASES,
  SPRINGS,
  THROW,
  type Phase,
} from "./config";
import { createParticles, resetMotion, type ParticleBuffer } from "./particles";
import { assignBandTargets, bandAlpha } from "./targets/band";
import { applyFieldTargets } from "./targets/field";
import { seedCollapse, stepGravity } from "./targets/physics";
import { sampleElements, sampleText } from "./targets/textMask";
import { createLoop } from "./ticker";
import { mono, paper, token } from "../theme";

export interface EngineOptions {
  getRevealElements: () => HTMLElement[];
  getHeroElements: () => HTMLElement[];
  onPhase?: (phase: Phase) => void;
  reducedMotion?: boolean;
  skipIntro?: boolean;
  floorAt?: (seed: number) => number;
  header?: () => HeaderHandle | null;
}

type HoldPhase = "gather" | "fall" | "fly" | "splat" | "rebuild";

export interface Release {
  charge: number;
  thrown: boolean;
}

/** Values of ParticleBuffer.hit once the globe breaks. */
const LEFT = 1;
const RIGHT = 2;
const TOP = 3;
const SHAKEN = 8;
const LOOSE = 9;

/** Room for the letters of the header. */
const SPARE = 40;

export class GlyphEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private opts: EngineOptions;

  private p: ParticleBuffer;
  private atlas: GlyphAtlas | null = null;
  private hot: GlyphAtlas[] = [];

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

  private hold: HoldPhase | null = null;
  private holdAt = 0;
  private holdX = 0;
  private holdY = 0;
  private spin = 0;
  private charge = 0;
  private onRebuilt: (() => void) | null = null;
  private onImpact: ((x: number, y: number, power: number) => void) | null = null;
  private impactAt = 0;
  private knocked = false;

  private ballX = 0;
  private ballY = 0;
  private ballVX = 0;
  private ballVY = 0;
  private radius = 0;
  /** Flat list of time, x, y. Newest last. */
  private trail: number[] = [];
  private spot: Spot = { x: 0, y: 0, z: 0 };

  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;

  constructor(canvas: HTMLCanvasElement, opts: EngineOptions) {
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) throw new Error("2D context unavailable");

    this.canvas = canvas;
    this.ctx = ctx;
    this.opts = opts;
    this.p = createParticles(DENSITY.desktop + SPARE);
  }

  start(): void {
    this.measure();

    this.atlas = getAtlas(mono(), paper(), this.dpr);
    this.hot = goldAtlases(this.dpr);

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
    const sample = sampleText({
      lines: ["JO\u2019S", "PORTFOLIO"],
      fontStack: token("--font-display", "sans-serif"),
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
    p.count = Math.min(this.budget, sample.count);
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
    this.returnLetters();
    this.hold = null;
    this.onRebuilt = null;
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

  startHold(x: number, y: number): boolean {
    if (this.mode === "intro" || this.destroyed) return false;
    if (!this.heroActive) this.enterHero();
    this.hold = "gather";
    this.holdAt = performance.now();
    this.holdX = x;
    this.holdY = y;
    this.ballX = x;
    this.ballY = y;
    this.ballVX = 0;
    this.ballVY = 0;
    this.trail = [this.holdAt, x, y];
    this.p.hit.fill(0);
    this.charge = 0;
    this.onRebuilt = null;
    return true;
  }

  moveHold(x: number, y: number, at = performance.now()): void {
    this.holdX = x;
    this.holdY = y;
    this.trail.push(at, x, y);
    if (this.trail.length > 90) this.trail.splice(0, 3);
  }

  private flick(now: number): { x: number; y: number } {
    const { trail } = this;
    const last = trail.length - 3;
    if (last < 3 || now - trail[last] > 70) return { x: 0, y: 0 };
    let first = last;
    while (first >= 3 && now - trail[first - 3] < 110) first -= 3;
    if (first === last) first -= 3;
    const dt = Math.min(0.11, Math.max(0.012, (trail[last] - trail[first]) / 1000));
    return {
      x: (trail[last + 1] - trail[first + 1]) / dt,
      y: (trail[last + 2] - trail[first + 2]) / dt,
    };
  }

  holdCharge(): number {
    return this.charge;
  }

  endHold(
    onRebuilt: () => void,
    onImpact: (x: number, y: number, power: number) => void,
    aim?: { x: number; y: number },
    at = performance.now()
  ): Release {
    if (this.hold !== "gather") return { charge: 0, thrown: false };
    const { p, charge } = this;
    this.onRebuilt = onRebuilt;
    this.onImpact = onImpact;
    this.holdAt = performance.now();
    if (charge < HOLD.minCharge) {
      this.hold = "rebuild";
      return { charge: 0, thrown: false };
    }

    const hand = aim ? { x: aim.x * 1900, y: aim.y * 1900 } : this.flick(at);
    const speed = Math.hypot(hand.x, hand.y);
    if (speed > THROW.minFlick) {
      const v = Math.min(THROW.maxSpeed, Math.max(THROW.minSpeed, speed));
      this.ballVX = (hand.x / speed) * v;
      this.ballVY = (hand.y / speed) * v;
      this.impactAt = 0;
      this.hold = "fly";
      return { charge, thrown: true };
    }
    this.hold = "fall";

    const power = HOLD.burst * (0.45 + charge * 0.55);
    for (let i = 0; i < p.count; i++) {
      const dx = p.x[i] - this.holdX;
      const dy = p.y[i] - this.holdY;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const v = power * (0.35 + p.seed[i] * 0.9);
      p.vx[i] = (dx / d) * v * 1.25;
      p.vy[i] = (dy / d) * v - 260 * charge;
      p.vrot[i] = (p.seed[i] - 0.5) * 16;
    }
    return { charge, thrown: false };
  }

  private globePoint(i: number, stretch: number, ux: number, uy: number): void {
    const { spot } = this;
    globeSpot(i, this.used, this.spin, this.radius, spot);
    if (stretch > 0.01) {
      const along = spot.x * ux + spot.y * uy;
      const thin = stretch * 0.45;
      spot.x += ux * along * (stretch + thin) - spot.x * thin;
      spot.y += uy * along * (stretch + thin) - spot.y * thin;
    }
  }

  private updateThrow(dt: number, t: number): void {
    const p = this.p;
    this.ballVY += THROW.gravity * dt;
    const stepX = this.ballVX * dt;
    const stepY = this.ballVY * dt;
    this.ballX += stepX;
    this.ballY += stepY;
    this.spin += dt * (2.4 + this.ballVX * 0.004);

    const speed = Math.hypot(this.ballVX, this.ballVY) || 1;
    const stretch = Math.min(THROW.stretch, speed / 4200);
    const settle = Math.min(1, dt * 14);
    let flying = 0;
    if (!this.knocked) this.knock(speed);

    for (let i = 0; i < p.count; i++) {
      if (p.hit[i] !== 0) {
        this.splatStep(i, dt);
        continue;
      }
      this.globePoint(i, stretch, this.ballVX / speed, this.ballVY / speed);
      p.x[i] += stepX;
      p.y[i] += stepY;
      p.x[i] += (this.ballX + this.spot.x - p.x[i]) * settle;
      p.y[i] += (this.ballY + this.spot.y - p.y[i]) * settle;
      const front = (this.spot.z + 1) / 2;
      p.alpha[i] += (0.14 + 0.86 * front - p.alpha[i]) * Math.min(1, dt * 10);

      const floor = this.opts.floorAt?.(p.seed[i]) ?? this.h * 0.9;
      if (p.x[i] <= 0) this.strike(i, LEFT, speed, floor);
      else if (p.x[i] >= this.w) this.strike(i, RIGHT, speed, floor);
      else if (p.y[i] <= 0) this.strike(i, TOP, speed, floor);
      else if (p.y[i] >= floor && this.ballVY > 0) this.strike(i, LOOSE, speed, floor);
      else flying++;
    }

    const sinceImpact = this.impactAt ? (this.clock - this.impactAt) / 1000 : 0;
    if (flying === 0 || sinceImpact > 0.6 || t > 4) {
      for (let i = 0; i < p.count; i++) {
        if (p.hit[i] !== 0) continue;
        p.hit[i] = LOOSE;
        p.vx[i] = this.ballVX * 0.3;
        p.vy[i] = this.ballVY * 0.3;
      }
      this.hold = "splat";
      this.holdAt = this.impactAt || this.clock;
    }
  }

  private knock(speed: number): void {
    const header = this.opts.header?.();
    const line = header?.line();
    if (!header || !this.atlas || line === null || line === undefined) return;
    if (this.ballVY >= 0 || this.ballY - this.radius > line) return;

    const p = this.p;
    const power = speed / THROW.maxSpeed;
    this.knocked = true;
    for (const { char, x, y, size } of header.letters()) {
      if (p.count >= p.capacity) break;
      const i = p.count++;
      const away = x - this.ballX;
      const near = 1 / (1 + Math.abs(away) / KNOCK.falloff);
      p.x[i] = p.hx[i] = x;
      p.y[i] = p.hy[i] = y;
      p.vx[i] =
        Math.sign(away) * (90 + Math.random() * 320) * near + this.ballVX * 0.2 * near;
      p.vy[i] = -(120 + Math.random() * 420) * near * (0.5 + power);
      p.rot[i] = 0;
      p.vrot[i] = (Math.random() - 0.5) * 16;
      p.alpha[i] = 1;
      p.glyph[i] = textGlyph(this.atlas, char);
      p.u[i] = size / ATLAS_FONT_PX;
      p.scale[i] = p.u[i];
      p.hit[i] = SHAKEN;
      p.delay[i] = this.clock + (Math.abs(away) / KNOCK.waveSpeed) * 1000;
    }
    header.knock(this.ballX, power);
  }

  private returnLetters(): void {
    if (!this.knocked) return;
    this.knocked = false;
    this.p.count = Math.min(this.p.count, this.used);
    this.opts.header?.()?.restore();
  }

  private strike(i: number, edge: number, speed: number, floor: number): void {
    const p = this.p;
    const power = speed / THROW.maxSpeed;
    if (!this.impactAt) {
      this.impactAt = this.clock;
      this.onImpact?.(p.x[i], p.y[i], power);
    }

    const side = edge === LEFT || edge === RIGHT;
    const off = side ? p.y[i] - this.ballY : p.x[i] - this.ballX;
    const scatter = (Math.random() + Math.random() + Math.random() - 1.5) * speed;
    const run = off * (4 + 7 * power) * (0.25 + Math.random() * 1.5) + scatter * 0.4;

    if (edge !== LOOSE && Math.random() < THROW.stick) {
      p.hit[i] = edge;
      p.vx[i] = side ? 0 : run;
      p.vy[i] = side ? run : 0;
      const rim = Math.exp(-Math.pow(off / (this.radius * 0.9), 2));
      const finger = 0.35 + 0.65 * Math.abs(Math.sin(off * 0.045 + this.spin));
      p.u[i] =
        4 + Math.pow(Math.random(), 1.7) * (26 + 120 * rim * finger) * (0.55 + power);
      p.delay[i] = this.clock + 380 + Math.random() * 1250;
      p.vrot[i] = 0;
      p.scale[i] = 0.34 + Math.random() * 0.16;
      return;
    }

    p.hit[i] = LOOSE;
    const back = speed * (0.06 + 0.5 * Math.pow(Math.random(), 1.6));
    p.vx[i] = edge === LEFT ? back : edge === RIGHT ? -back : run;
    p.vy[i] = side ? run * 0.8 - 120 : edge === TOP ? back : -back * 1.15 - 140;
    // Just above the floor, or fall() treats it as landed.
    if (edge === LOOSE) p.y[i] = floor - 2;
    p.vrot[i] = (Math.random() - 0.5) * 22;
  }

  private splatStep(i: number, dt: number): void {
    const p = this.p;
    let edge = p.hit[i];
    if (edge === SHAKEN) {
      if (this.clock < p.delay[i]) return;
      edge = p.hit[i] = LOOSE;
    }
    if (edge === LOOSE || edge === 0) {
      this.fall(i, dt);
      return;
    }

    const grip = Math.min(1, dt * 7);
    const seat = Math.min(1, dt * 20);
    p.alpha[i] += (1 - p.alpha[i]) * Math.min(1, dt * 14);
    if (edge === TOP) {
      p.vx[i] -= p.vx[i] * grip;
      p.x[i] += p.vx[i] * dt;
      p.y[i] += (p.u[i] - p.y[i]) * seat;
    } else {
      const drip = 14 + 240 * p.seed[i] * p.seed[i] * p.seed[i];
      p.vy[i] += (drip - p.vy[i]) * grip;
      p.y[i] += p.vy[i] * dt;
      const wall = edge === LEFT ? p.u[i] : this.w - p.u[i];
      p.x[i] += (wall - p.x[i]) * seat;
    }
    if (this.clock > p.delay[i]) {
      p.hit[i] = LOOSE;
      p.vx[i] = edge === LEFT ? 60 * p.seed[i] : edge === RIGHT ? -60 * p.seed[i] : 0;
      p.vrot[i] = (p.seed[i] - 0.5) * 10;
    }
  }

  private updateHold(dt: number): void {
    const p = this.p;
    const t = (this.clock - this.holdAt) / 1000;
    const spring = SPRINGS[this.hold === "gather" ? "hold" : "rebuild"];

    if (this.hold === "gather") {
      this.charge = Math.min(1, Math.max(0, (t * 1000) / HOLD.chargeTime));
      this.spin += dt * (0.7 + this.charge * 2.6);
      const shake = this.charge * this.charge * 3.2;
      this.radius = Math.min(HOLD.radius, this.w * 0.31) * (1.04 - this.charge * 0.2);

      const { k: pullK, c: pullC } = THROW.drag;
      this.ballVX += ((this.holdX - this.ballX) * pullK - this.ballVX * pullC) * dt;
      this.ballVY += ((this.holdY - this.ballY) * pullK - this.ballVY * pullC) * dt;
      const stepX = this.ballVX * dt;
      const stepY = this.ballVY * dt;
      this.ballX += stepX;
      this.ballY += stepY;
      this.spin += this.ballVX * dt * 0.003;
      const speed = Math.hypot(this.ballVX, this.ballVY) || 1;
      const stretch = Math.min(THROW.stretch, speed / 4200);
      const untwist = Math.pow(0.02, dt);

      for (let i = 0; i < p.count; i++) {
        this.globePoint(i, stretch, this.ballVX / speed, this.ballVY / speed);

        const dx = p.hx[i] - this.holdX;
        const dy = p.hy[i] - this.holdY;
        const reach = Math.sqrt(dx * dx + dy * dy) / HOLD.gatherSpeed;
        let k = Math.min(1, Math.max(0, (t - reach) / HOLD.gatherTime));
        k = k * k * (3 - 2 * k);

        const front = (this.spot.z + 1) / 2;
        p.x[i] += stepX * k;
        p.y[i] += stepY * k;
        p.tx[i] =
          p.hx[i] + (this.ballX + this.spot.x - p.hx[i]) * k + (Math.random() - 0.5) * shake;
        p.ty[i] =
          p.hy[i] + (this.ballY + this.spot.y - p.hy[i]) * k + (Math.random() - 0.5) * shake;
        p.targetAlpha[i] = 1 - k + k * (0.1 + 0.9 * front * front);
        p.scale[i] += (0.3 + k * (front - 0.35) * 0.2 - p.scale[i]) * Math.min(1, dt * 8);
        p.rot[i] *= untwist;
        p.heat[i] = Math.max(p.heat[i], k * this.charge * HOLD.glow);
      }
      this.integrate(dt, spring.k, spring.c);
      this.easeAlpha(dt, 10);
      this.driftGlyphs(500 - this.charge * 380);
      return;
    }

    if (this.hold === "fly") {
      this.updateThrow(dt, t);
      return;
    }

    if (this.hold === "splat") {
      for (let i = 0; i < p.count; i++) this.splatStep(i, dt);
      if (t >= THROW.splatTime) {
        this.hold = "rebuild";
        this.holdAt = this.clock;
      }
      return;
    }

    if (this.hold === "fall") {
      for (let i = 0; i < p.count; i++) this.fall(i, dt);
      if (t >= HOLD.fallTime) {
        this.hold = "rebuild";
        this.holdAt = this.clock;
      }
      return;
    }

    const untwist = Math.pow(0.004, dt);
    for (let i = 0; i < p.count; i++) {
      const wait = (p.hx[i] / this.w) * HOLD.returnSweep + p.seed[i] * 0.14;
      if (t < wait) {
        this.splatStep(i, dt);
        continue;
      }
      const ax = (p.hx[i] - p.x[i]) * spring.k - p.vx[i] * spring.c;
      const ay = (p.hy[i] - p.y[i]) * spring.k - p.vy[i] * spring.c;
      p.vx[i] += ax * dt;
      p.vy[i] += ay * dt;
      p.x[i] += p.vx[i] * dt;
      p.y[i] += p.vy[i] * dt;
      p.rot[i] *= untwist;
      p.alpha[i] += (1 - p.alpha[i]) * Math.min(1, dt * 8);
      const size = i < this.used ? 0.33 : p.u[i];
      p.scale[i] += (size - p.scale[i]) * Math.min(1, dt * 6);
    }

    if (t >= HOLD.returnSweep + HOLD.returnTime) {
      const done = this.onRebuilt;
      this.hold = null;
      this.onRebuilt = null;
      this.onImpact = null;
      resetMotion(p);
      this.returnLetters();
      p.targetAlpha.fill(1, 0, p.count);
      done?.();
    }
  }

  private fall(i: number, dt: number): void {
    const p = this.p;
    const floor = this.opts.floorAt?.(p.seed[i]) ?? this.h * 0.9;

    if (i < this.used) {
      p.alpha[i] += (0.5 + p.seed[i] * 0.5 - p.alpha[i]) * Math.min(1, dt * 9);
    } else {
      p.scale[i] += (p.u[i] * KNOCK.grow - p.scale[i]) * Math.min(1, dt * 4);
    }
    p.vy[i] += HOLD.gravity * dt;
    p.x[i] += p.vx[i] * dt;
    p.y[i] += p.vy[i] * dt;
    p.rot[i] += p.vrot[i] * dt;

    if ((p.x[i] < 8 && p.vx[i] < 0) || (p.x[i] > this.w - 8 && p.vx[i] > 0)) {
      p.vx[i] *= -0.4;
    }
    if (p.y[i] > floor) {
      p.y[i] = floor;
      p.vy[i] = Math.abs(p.vy[i]) < 60 ? 0 : -p.vy[i] * 0.26;
      p.vx[i] *= 0.7;
      p.vrot[i] *= 0.4;
    }
  }

  private tick = (now: number, dt: number): void => {
    if (this.destroyed || !this.atlas) return;
    this.clock = now;

    if (this.mode === "intro") this.updateIntro(dt);
    else if (this.mode === "hero" || this.heroActive) this.updateHero(dt);
    else if (this.p.count === 0) {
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
        const untwist = Math.pow(0.001, dt);
        for (let i = 0; i < p.count; i++) p.rot[i] *= untwist;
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
    if (this.hold) {
      this.updateHold(dt);
      warm(this.p, dt);
      return;
    }
    const p = this.p;
    const r = HERO.radius;
    const r2 = r * r;
    const untwist = Math.pow(0.02, dt);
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
      p.rot[i] *= untwist;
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
    drawParticles(ctx, atlas, p, this.hot);
  }
}
