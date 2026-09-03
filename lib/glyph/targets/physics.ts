import { PHYSICS } from "../config";
import type { ParticleBuffer } from "../particles";

export function seedCollapse(p: ParticleBuffer, width: number): void {
  for (let i = 0; i < p.count; i++) {
    const seed = p.seed[i];
    p.delay[i] = (p.x[i] / width) * PHYSICS.cascade + seed * 0.05;
    const off = (p.x[i] - width / 2) / (width / 2);
    p.vx[i] += off * 240 * (0.55 + seed * 0.9) + (seed - 0.5) * 70;
    p.vy[i] += seed * 40;
    p.vrot[i] = (seed - 0.5) * 2 * PHYSICS.spinMax;
    p.targetAlpha[i] = 0.55 + seed * 0.45;
  }
}

export function stepGravity(
  p: ParticleBuffer,
  dt: number,
  height: number,
  reduceSpin: boolean,
  elapsed: number
): void {
  const base = height * PHYSICS.floorRatio;

  for (let i = 0; i < p.count; i++) {
    if (elapsed < p.delay[i]) continue;

    const floor = base + (p.seed[i] - 0.5) * 2 * PHYSICS.floorJitter;

    p.vy[i] += PHYSICS.gravity * dt;

    p.x[i] += p.vx[i] * dt;
    p.y[i] += p.vy[i] * dt;

    if (!reduceSpin) {
      p.rot[i] += p.vrot[i] * dt;
    }

    if (p.y[i] > floor) {
      p.y[i] = floor;
      p.vy[i] *= -PHYSICS.restitution;
      p.vx[i] *= 0.72;
      p.vrot[i] *= 0.5;
      if (Math.abs(p.vy[i]) < 26) {
        p.vy[i] = 0;
        p.vrot[i] *= 0.2;
      }
    }
  }
}
