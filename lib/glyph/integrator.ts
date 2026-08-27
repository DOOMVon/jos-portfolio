import type { ParticleBuffer } from "./particles";

/**
 * Motion primitives shared by every glyph surface on the site.
 *
 * These were private methods on the intro engine. They are lifted verbatim so
 * the landing page keeps behaving exactly as it did, while the Malvin blocks,
 * the information overlay and the photo effect can seek targets with the same
 * physics instead of each inventing its own easing.
 */

/**
 * Critically damped spring towards (tx, ty). No allocation.
 *
 * `c` should be 2*sqrt(k) at the call site: that is the damping at which a
 * particle reaches its target in the shortest time without overshooting.
 * Overshoot is what makes assembly animations look bouncy and cheap.
 */
export function springStep(
  p: ParticleBuffer,
  dt: number,
  k: number,
  c: number
): void {
  for (let i = 0; i < p.count; i++) {
    const ax = (p.tx[i] - p.x[i]) * k - p.vx[i] * c;
    const ay = (p.ty[i] - p.y[i]) * k - p.vy[i] * c;
    p.vx[i] += ax * dt;
    p.vy[i] += ay * dt;
    p.x[i] += p.vx[i] * dt;
    p.y[i] += p.vy[i] * dt;
  }
}

/** Exponential approach of alpha towards targetAlpha. */
export function easeAlphaStep(
  p: ParticleBuffer,
  dt: number,
  rate: number
): void {
  const f = Math.min(1, dt * rate);
  for (let i = 0; i < p.count; i++) {
    p.alpha[i] += (p.targetAlpha[i] - p.alpha[i]) * f;
  }
}

/**
 * Smoothstep falloff, used wherever the cursor disturbs a field. Shared so
 * the hero, the block wave and the photo effect all soften at the same rate
 * and the three read as one interaction rather than three.
 */
export function smoothFalloff(distance: number, radius: number): number {
  if (distance >= radius) return 0;
  const n = 1 - distance / radius;
  return n * n * (3 - 2 * n);
}
