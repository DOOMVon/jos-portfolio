import { PHYSICS } from "../config";
import type { ParticleBuffer } from "../particles";

/**
 * Phase 03 — Collapse.
 *
 * The only phase where particles are not seeking a target. Gravity takes over,
 * each glyph carries angular velocity proportional to its horizontal speed
 * (so the tumble looks like it came from the fall, not from a random number),
 * and the floor absorbs most of the energy on contact.
 */
export function seedCollapse(p: ParticleBuffer, width: number): void {
  for (let i = 0; i < p.count; i++) {
    const seed = p.seed[i];
    // Left falls first. A uniform drop reads as a slab; a cascade reads as
    // the structure losing its hold, which is the point of the beat.
    p.delay[i] = (p.x[i] / width) * PHYSICS.cascade + seed * 0.05;
    // Outward nudge proportional to distance from centre, so the structure
    // opens as it falls instead of dropping as a single slab. A uniform
    // nudge just shifts the pile; this one spreads it across the viewport.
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

    // Uneven floor so the glyphs settle into a shallow drift instead of a
    // single scanline.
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
      // Settle: below this threshold the glyph stops rather than jittering
      // against the floor forever.
      if (Math.abs(p.vy[i]) < 26) {
        p.vy[i] = 0;
        p.vrot[i] *= 0.2;
      }
    }
  }
}
