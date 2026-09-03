import { glyphForDepth } from "../atlas";
import type { GlyphBehaviour, GlyphSurface } from "../surface";

const SPREAD = 46;

export class DecodeBehaviour implements GlyphBehaviour {
  source: (() => HTMLElement[]) | null = null;
  origin: (() => { x: number; y: number }) | null = null;
  sampler:
    | ((els: HTMLElement[], max?: number) => { x: Float32Array; y: Float32Array; count: number })
    | null = null;

  target = 0;
  private progress = 0;

  private home: { x: Float32Array; y: Float32Array; count: number } | null = null;
  private drift: Float32Array | null = null;
  private lastSwap: Float32Array | null = null;

  isActive(): boolean {
    return !(
      (this.progress < 0.002 && this.target < 0.002) ||
      (this.progress > 0.998 && this.target > 0.998)
    );
  }

  get value(): number {
    return this.progress;
  }

  invalidate(): void {
    this.home = null;
  }

  layout(): void {
    this.home = null;
  }

  private ensure(s: GlyphSurface): void {
    if (this.home || !this.source || !this.sampler) return;
    const els = this.source();
    if (els.length === 0) return;

    const sample = this.sampler(els, Math.min(s.p.capacity, 700));
    if (sample.count === 0) return;

    const o = this.origin?.() ?? { x: 0, y: 0 };
    const x = new Float32Array(sample.count);
    const y = new Float32Array(sample.count);
    for (let i = 0; i < sample.count; i++) {
      x[i] = sample.x[i] - o.x;
      y[i] = sample.y[i] - o.y;
    }

    const drift = new Float32Array(sample.count * 2);
    for (let i = 0; i < sample.count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.35 + Math.random() * 0.65;
      drift[i * 2] = Math.cos(a) * r;
      drift[i * 2 + 1] = (Math.sin(a) * r - 0.5) * 0.9;
    }

    this.home = { x, y, count: sample.count };
    this.drift = drift;
    this.lastSwap = new Float32Array(sample.count);

    const p = s.p;
    p.count = Math.min(p.capacity, sample.count);
    for (let i = 0; i < p.count; i++) {
      p.x[i] = x[i];
      p.y[i] = y[i];
      p.alpha[i] = 0;
      p.scale[i] = 0.3;
      p.glyph[i] = s.atlas ? glyphForDepth(s.atlas, 0.4, Math.random()) : 0;
    }
  }

  update(s: GlyphSurface, dt: number, now: number): void {
    this.ensure(s);
    const home = this.home;
    const drift = this.drift;
    const swap = this.lastSwap;
    if (!home || !drift || !swap || !s.atlas) return;

    this.progress += (this.target - this.progress) * Math.min(1, dt * 5.5);
    const q = this.progress;

    const field = Math.sin(Math.min(1, Math.max(0, q)) * Math.PI);

    const p = s.p;
    for (let i = 0; i < p.count; i++) {
      const stagger = 1 - (i / p.count) * 0.35;
      const local = Math.min(1, Math.max(0, q * (1 + 0.35) - (1 - stagger)));

      p.x[i] = home.x[i] + drift[i * 2] * SPREAD * local;
      p.y[i] = home.y[i] + drift[i * 2 + 1] * SPREAD * local;
      p.scale[i] = 0.3 - local * 0.06;
      p.alpha[i] = field * (0.35 + 0.55 * (1 - local));

      if (field > 0.06 && now - swap[i] > 70 + (i % 7) * 26) {
        swap[i] = now;
        p.glyph[i] = glyphForDepth(s.atlas, 0.2 + local * 0.5, Math.random());
      }
    }
  }
}
