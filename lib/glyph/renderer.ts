import { ATLAS_FONT_PX } from "./config";
import type { GlyphAtlas } from "./atlas";
import type { ParticleBuffer } from "./particles";

/** CSS px width of one atlas cell drawn at scale 1. */
export const BASE_SIZE = ATLAS_FONT_PX * 1.4;

/** Blit every live particle from the atlas. */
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
