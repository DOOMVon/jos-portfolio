import { getAtlas, type GlyphAtlas } from "./atlas";
import { MAX_DPR } from "./config";
import { createParticles, type ParticleBuffer } from "./particles";
import { drawParticles } from "./renderer";
import { subscribe } from "./ticker";

/**
 * A canvas bound to its own particle buffer and one pluggable behaviour.
 *
 * The intro engine owns the whole viewport and runs a phase machine, which is
 * right for a sequence that happens once. Everything in the Malvin section is
 * the opposite shape: many small independent fields that start and stop on
 * pointer input, several of which can be live at the same time. That is what
 * this is for.
 *
 * Both sit on the same primitives -- atlas, particle buffer, integrator,
 * renderer, ticker -- so the material is literally the same, not merely
 * similar.
 *
 * A surface subscribes to the shared ticker only while its behaviour reports
 * itself active, so four idle blocks cost nothing per frame.
 */

export interface GlyphBehaviour {
  /** Called on mount and whenever the surface resizes. */
  layout?(surface: GlyphSurface): void;
  /** Called once per frame while running. */
  update(surface: GlyphSurface, dt: number, now: number): void;
  /**
   * Return false when there is nothing left to animate. The surface then
   * clears itself and unsubscribes until something wakes it.
   */
  isActive(surface: GlyphSurface): boolean;
  /** Optional painting beneath the particles, e.g. the wave's own body. */
  prePaint?(surface: GlyphSurface): void;
  /** Optional custom painting after the particles are blitted. */
  paint?(surface: GlyphSurface): void;
}

export interface SurfaceOptions {
  /** Maximum particles this surface will ever hold. */
  capacity: number;
  /** Ink colour for the atlas, e.g. the page background for a light block. */
  color: string;
  /** CSS custom property naming the font stack. */
  fontVar?: string;
}

export class GlyphSurface {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly p: ParticleBuffer;

  atlas: GlyphAtlas | null = null;

  /** CSS pixel size of the surface. */
  w = 0;
  h = 0;
  dpr = 1;

  /** Pointer position in surface-local CSS px, and whether it is inside. */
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
    const fontVar = this.options.fontVar ?? "--font-utility";
    const stack =
      getComputedStyle(document.documentElement)
        .getPropertyValue(fontVar)
        .trim() || "monospace";

    this.measure();
    this.atlas = getAtlas(stack, this.options.color, this.dpr);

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

  /** Wake the surface. Idempotent. */
  run(): void {
    if (this.destroyed || this.unsubscribe || !this.behaviour) return;
    this.unsubscribe = subscribe(this.tick);
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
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
    }
  };
}
