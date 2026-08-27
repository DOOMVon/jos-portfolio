import type { ParticleBuffer } from "../particles";

/**
 * Phase 02 — Generative character field.
 *
 * A Lissajous ribbon folded by a slow second harmonic, with every particle
 * given a lateral offset inside a tube around the curve. The offset is the
 * important part: without it the structure is a rope and the glyphs merge
 * into a white cord. With it, the ribbon has a cross-section and reads as a
 * volume of characters flowing through space.
 *
 * Each particle owns a fixed position `u` along the curve, so the structure
 * has continuity: the same particle stays in the same place on the ribbon
 * while the ribbon itself twists. That is what separates this from a
 * particle cloud.
 *
 * Deliberately not a DNA icon. It is a twisting orbital body that happens to
 * be made of characters.
 */

const TAU = Math.PI * 2;

/** Coprime frequencies so the figure never visually repeats. */
const FX = 3;
const FY = 2;
const FZ = 5;

/** Tube radius in px at unit depth. */
const THICKNESS = 34;

export function applyFieldTargets(
  p: ParticleBuffer,
  width: number,
  height: number,
  t: number
): void {
  const cx = width * 0.5;
  const cy = height * 0.5;
  const r = Math.min(width, height) * 0.33;

  for (let i = 0; i < p.count; i++) {
    const u = p.u[i];
    const seed = p.seed[i];
    // Second independent seed, derived rather than stored.
    const seed2 = (seed * 97.13) % 1;

    const a = u * TAU;

    const sx = Math.sin(a * FX + t * 0.19);
    const sy = Math.sin(a * FY + t * 0.13 + 1.1);
    // Fold on FZ, not FY: sharing a frequency with `sy` correlates the two
    // and drags the whole composition off centre.
    const fold = 0.58 + 0.42 * Math.cos(a * FZ - t * 0.11);
    const z = (Math.sin(a * FZ + t * 0.23) + 1) * 0.5;

    const perspective = 0.74 + z * 0.4;

    // Cross-section: an even disc around the curve point, rotating slowly.
    const ang = seed * TAU * 7 + t * 0.35;
    const rad = Math.sqrt(seed2) * THICKNESS * (0.45 + z * 0.75);

    // Controlled wander. Two out-of-phase sines, never per-frame random, so
    // the motion is organic and never jitters.
    const wx = Math.sin(t * 0.6 + seed * 31.4) * 5 * (0.4 + z);
    const wy = Math.cos(t * 0.47 + seed * 17.9) * 5 * (0.4 + z);

    p.tx[i] = cx + sx * fold * r * 1.42 * perspective + Math.cos(ang) * rad + wx;
    p.ty[i] = cy + sy * fold * r * 0.94 * perspective + Math.sin(ang) * rad * 0.8 + wy;

    p.depth[i] = z;
    p.scale[i] = 0.3 + z * 0.32;
    p.targetAlpha[i] = 0.22 + z * 0.72;
  }
}
