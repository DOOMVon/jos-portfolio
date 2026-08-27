import type { ParticleBuffer } from "../particles";

/**
 * Phase 01 — Loading.
 *
 * A shaded block of characters on a fixed cell grid, revealed by a wavefront
 * travelling left to right. Cell density is driven by a smooth 2D field, so
 * light glyphs fall where the field is weak and heavy glyphs where it is
 * strong: the block has tone, the way character art does, instead of being a
 * filled rectangle.
 *
 * The elliptical falloff is deliberate. It leaves a lens shape hanging in the
 * middle of the screen that the field phase then unfolds into a ribbon, so
 * the two phases share a silhouette and the transition has somewhere to go.
 */

const CELL_W = 9.6;
const CELL_H = 12;
const MAX_W = 1120;
const BLOCK_H = 250;

/** Below this the cell is empty. Sets the block's coverage, roughly 72%. */
const CUTOFF = 0.16;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Lays the band out and returns how many particles it consumed. Anything
 * beyond that is parked and faded by the engine.
 */
export function assignBandTargets(
  p: ParticleBuffer,
  width: number,
  height: number,
  margin: number
): number {
  const boxW = Math.min(width - margin * 2, MAX_W);
  const boxH = Math.min(BLOCK_H, height * 0.4);
  const cols = Math.max(8, Math.floor(boxW / CELL_W));
  const rows = Math.max(4, Math.floor(boxH / CELL_H));

  const left = (width - cols * CELL_W) / 2;
  const top = (height - rows * CELL_H) / 2;

  let n = 0;

  // Column-major so particle index maps to horizontal position. That is what
  // lets the reveal wavefront read straight off `u`.
  for (let col = 0; col < cols && n < p.count; col++) {
    const gx = (col / (cols - 1)) * 2 - 1;

    for (let row = 0; row < rows && n < p.count; row++) {
      const gy = (row / (rows - 1)) * 2 - 1;

      const r = Math.sqrt(gx * gx + gy * gy * 1.05);
      const edge = 1 - smoothstep(0.72, 1.02, r);
      if (edge <= 0) continue;

      // Two out-of-phase waves give the block an internal grain rather than a
      // uniform fill.
      const wave =
        0.5 + 0.5 * Math.sin(gx * 6.1 - gy * 3.4 + Math.sin(gy * 2.2) * 1.4);
      const v = edge * (0.28 + 0.72 * wave);
      if (v < CUTOFF) continue;

      p.tx[n] = left + col * CELL_W + CELL_W / 2;
      p.ty[n] = top + row * CELL_H + CELL_H / 2;
      p.depth[n] = v;
      p.scale[n] = 0.34 + v * 0.26;
      n++;
    }
  }

  // Re-key `u` to the particles actually used so the wavefront covers exactly
  // the block, not the whole buffer.
  for (let i = 0; i < n; i++) p.u[i] = i / n;

  return n;
}

/**
 * Wavefront alpha. `progress` is 0..1 through the loading phase.
 * The overshoot means the tail of the block is fully lit slightly before the
 * phase ends, so the handoff into the field is never a cut.
 */
export function bandAlpha(u: number, progress: number): number {
  const a = (progress * 1.16 - u) * 6.5;
  return a < 0 ? 0 : a > 1 ? 1 : a;
}
