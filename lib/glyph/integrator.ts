import type { ParticleBuffer } from "./particles";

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

/** Speed heats a letter up, and it cools once it slows down. In pixels a second. */
const WARM_FROM = 90;
const HOT_AT = 650;
const COOLING = 6;

export function warm(p: ParticleBuffer, dt: number): void {
  const left = Math.exp(-dt * COOLING);
  for (let i = 0; i < p.count; i++) {
    const speed = Math.sqrt(p.vx[i] * p.vx[i] + p.vy[i] * p.vy[i]);
    const heat = Math.min(1, (speed - WARM_FROM) / (HOT_AT - WARM_FROM));
    p.heat[i] = Math.max(p.heat[i] * left, heat);
  }
}

export function smoothFalloff(distance: number, radius: number): number {
  if (distance >= radius) return 0;
  const n = 1 - distance / radius;
  return n * n * (3 - 2 * n);
}
