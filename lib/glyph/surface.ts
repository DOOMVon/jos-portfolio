import { frontAtlas, getAtlas, type GlyphAtlas } from "./atlas";
import { MAX_DPR } from "./config";
import { createParticles, type ParticleBuffer } from "./particles";
import { drawParticles } from "./renderer";
import { subscribe } from "./ticker";
import { mono } from "../theme";

export interface GlyphBehaviour {
  layout?(surface: GlyphSurface): void;
  update(surface: GlyphSurface, dt: number, now: number): void;
  isActive(surface: GlyphSurface): boolean;
  /** True while the drawing should stay up but nothing in it moves. */
  isResting?(): boolean;
  prePaint?(surface: GlyphSurface): void;
  paint?(surface: GlyphSurface): void;
}

export interface SurfaceOptions {
  capacity: number;
  /** Without one the letters are in what the page is printed in. */
  color?: string;
}

export class GlyphSurface {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly p: ParticleBuffer;

  atlas: GlyphAtlas | null = null;

  w = 0;
  h = 0;
  dpr = 1;

  px = -9999;
  py = -9999;
  pointerInside = false;

  private options: SurfaceOptions;
  private behaviour: GlyphBehaviour | null = null;
  private unsubscribe: (() => void) | null = null;
  private observer: ResizeObserver | null = null;
  private destroyed = false;

  constructor(canvas: HTMLCanvasElement, options: SurfaceOptions) {
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) throw new Error("2D context unavailable");
    this.canvas = canvas;
    this.ctx = ctx;
    this.options = options;
    this.p = createParticles(options.capacity);
  }

  mount(): void {
    this.measure();
    const { color } = this.options;
    this.atlas = color ? getAtlas(mono(), color, this.dpr) : frontAtlas(this.dpr);

    this.observer = new ResizeObserver(() => {
      this.measure();
      if (this.behaviour?.layout) this.behaviour.layout(this);
    });
    this.observer.observe(this.canvas);
  }

  destroy(): void {
    this.destroyed = true;
    this.stop();
    this.observer?.disconnect();
    this.observer = null;
    this.behaviour = null;
  }

  setBehaviour(behaviour: GlyphBehaviour | null): void {
    this.behaviour = behaviour;
    if (behaviour?.layout) behaviour.layout(this);
  }

  run(): void {
    if (this.destroyed || this.unsubscribe || !this.behaviour) return;
    this.canvas.style.visibility = "visible";
    this.unsubscribe = subscribe(this.tick);
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.canvas.style.visibility = "hidden";
  }

  pointer(x: number, y: number, inside: boolean): void {
    this.px = x;
    this.py = y;
    this.pointerInside = inside;
  }

  clear(): void {
    this.ctx.clearRect(0, 0, this.w, this.h);
  }

  private measure(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.w = Math.max(1, rect.width);
    this.h = Math.max(1, rect.height);
    this.dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);

    this.canvas.width = Math.floor(this.w * this.dpr);
    this.canvas.height = Math.floor(this.h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  private tick = (now: number, dt: number): void => {
    const behaviour = this.behaviour;
    if (this.destroyed || !behaviour || !this.atlas) return;

    behaviour.update(this, dt, now);

    this.clear();
    behaviour.prePaint?.(this);
    drawParticles(this.ctx, this.atlas, this.p);
    behaviour.paint?.(this);

    if (!behaviour.isActive(this)) {
      this.clear();
      this.stop();
    } else if (behaviour.isResting?.()) {
      this.unsubscribe?.();
      this.unsubscribe = null;
    }
  };
}
