import { FOLD } from "../config";
import { glyphForDepth } from "../atlas";
import type { GlyphBehaviour, GlyphSurface } from "../surface";
import type { MaskSample } from "../targets/textMask";

function byX(s: MaskSample): Uint16Array {
  return Uint16Array.from({ length: s.count }, (_, i) => i).sort(
    (a, b) => s.x[a] - s.x[b]
  );
}

export class DecodeBehaviour implements GlyphBehaviour {
  progress = 1;

  private startedAt = 0;
  private fromX = new Float32Array(0);
  private fromY = new Float32Array(0);
  private toX = new Float32Array(0);
  private toY = new Float32Array(0);

  isActive(): boolean {
    return this.progress < 1;
  }

  /** Without `from`, the characters leave from wherever they are now. */
  morph(s: GlyphSurface, to: MaskSample, from: MaskSample | null): void {
    const p = s.p;
    const source = from ?? {
      x: p.x.slice(0, p.count),
      y: p.y.slice(0, p.count),
      count: p.count,
    };
    if (to.count === 0 || source.count === 0) return;

    const n = Math.min(p.capacity, Math.max(source.count, to.count));
    const a = byX(source);
    const b = byX(to);
    this.fromX = new Float32Array(n);
    this.fromY = new Float32Array(n);
    this.toX = new Float32Array(n);
    this.toY = new Float32Array(n);
    p.count = n;

    for (let i = 0; i < n; i++) {
      const f = a[Math.floor((i * source.count) / n)];
      const t = b[Math.floor((i * to.count) / n)];
      this.fromX[i] = source.x[f];
      this.fromY[i] = source.y[f];
      this.toX[i] = to.x[t];
      this.toY[i] = to.y[t];
      p.x[i] = this.fromX[i];
      p.y[i] = this.fromY[i];
      p.alpha[i] = 0;
      if (s.atlas) p.glyph[i] = glyphForDepth(s.atlas, 0.5, Math.random());
    }
    this.startedAt = performance.now();
    this.progress = 0;
  }

  update(s: GlyphSurface, _dt: number, now: number): void {
    const t = Math.min(1, Math.max(0, (now - this.startedAt) / FOLD.time));
    this.progress = t;
    const p = s.p;
    const shown = Math.min(1, t / 0.1, (1 - t) / 0.16);

    for (let i = 0; i < p.count; i++) {
      const wait = (i / p.count) * FOLD.stagger;
      const k = Math.min(1, Math.max(0, (t - wait) / (1 - FOLD.stagger)));
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(2 - 2 * k, 3) / 2;
      const loose = Math.sin(e * Math.PI) * (p.seed[i] - 0.5) * FOLD.scatter;
      p.x[i] = this.fromX[i] + (this.toX[i] - this.fromX[i]) * e;
      p.y[i] = this.fromY[i] + (this.toY[i] - this.fromY[i]) * e + loose;
      p.scale[i] = 0.3;
      p.alpha[i] = shown * (0.55 + 0.45 * p.seed[i]);
    }
  }
}
