import type { ParticleBuffer } from "../particles";

const TAU = Math.PI * 2;

const FX = 3;
const FY = 2;
const FZ = 5;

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
    const seed2 = (seed * 97.13) % 1;

    const a = u * TAU;

    const sx = Math.sin(a * FX + t * 0.19);
    const sy = Math.sin(a * FY + t * 0.13 + 1.1);
    const fold = 0.58 + 0.42 * Math.cos(a * FZ - t * 0.11);
    const z = (Math.sin(a * FZ + t * 0.23) + 1) * 0.5;

    const perspective = 0.74 + z * 0.4;

    const ang = seed * TAU * 7 + t * 0.35;
    const rad = Math.sqrt(seed2) * THICKNESS * (0.45 + z * 0.75);

    const wx = Math.sin(t * 0.6 + seed * 31.4) * 5 * (0.4 + z);
    const wy = Math.cos(t * 0.47 + seed * 17.9) * 5 * (0.4 + z);

    p.tx[i] = cx + sx * fold * r * 1.42 * perspective + Math.cos(ang) * rad + wx;
    p.ty[i] = cy + sy * fold * r * 0.94 * perspective + Math.sin(ang) * rad * 0.8 + wy;

    p.depth[i] = z;
    p.scale[i] = 0.3 + z * 0.32;
    p.targetAlpha[i] = 0.22 + z * 0.72;
  }
}
