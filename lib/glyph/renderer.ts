import { ATLAS_FONT_PX } from "./config";
import type { GlyphAtlas } from "./atlas";
import type { ParticleBuffer } from "./particles";

/** CSS px width of one atlas cell drawn at scale 1. */
export const BASE_SIZE = ATLAS_FONT_PX * 1.4;

/**
 * Blit every live particle from the atlas.
 *
 * Lifted verbatim from the intro engine so the landing page renders
 * identically, and so the Malvin surfaces share one drawing path rather than
 * each writing its own loop with slightly different rounding.
 *
 * The caller owns clearing: a fullscreen surface clears everything, a block
 * surface clears only its own canvas.
 */
export function drawParticles(
  ctx: CanvasRenderingContext2D,
  atlas: GlyphAtlas,
  p: ParticleBuffer
): void {
  const cell = atlas.cell;
  const cols = atlas.cols;

  for (let i = 0; i < p.count; i++) {
    const a = p.alpha[i];
    if (a <= 0.008) continue;

    const g = p.glyph[i];
    const sx = (g % cols) * cell;
    const sy = ((g / cols) | 0) * cell;
    const size = BASE_SIZE * p.scale[i];
    const half = size / 2;

    ctx.globalAlpha = a > 1 ? 1 : a;

    const rot = p.rot[i];
    if (rot > 0.002 || rot < -0.002) {
      ctx.save();
      ctx.translate(p.x[i], p.y[i]);
      ctx.rotate(rot);
      ctx.drawImage(atlas.canvas, sx, sy, cell, cell, -half, -half, size, size);
      ctx.restore();
    } else {
      // The common case. Skipping the transform entirely costs nothing
      // outside phases where rotation is the point.
      ctx.drawImage(
        atlas.canvas,
        sx,
        sy,
        cell,
        cell,
        p.x[i] - half,
        p.y[i] - half,
        size,
        size
      );
    }
  }

  ctx.globalAlpha = 1;
}
