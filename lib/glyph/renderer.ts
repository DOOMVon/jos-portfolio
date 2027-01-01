import { ATLAS_FONT_PX } from "./config";
import type { GlyphAtlas } from "./atlas";
import { flake } from "../foil";
import { isDay } from "../theme";
import type { ParticleBuffer } from "./particles";

export const BASE_SIZE = ATLAS_FONT_PX * 1.4;

/** The share of a tile that letters reach. The empty rest is never drawn. */
const INK_W = 0.5;
const INK_H = 0.75;

/** A letter has one colour or the other, so they turn one by one and never look muddy. */
export const isHot = (heat: number, seed: number) => heat > 0.12 + seed * 0.8;

export function drawParticles(
  ctx: CanvasRenderingContext2D,
  atlas: GlyphAtlas,
  p: ParticleBuffer,
  /** The same letters in gold, a sheet for every tone. */
  hot: GlyphAtlas[] = []
): void {
  const cell = atlas.cell;
  const cols = atlas.cols;
  const inkW = cell * INK_W;
  const inkH = cell * INK_H;
  const left = (cell - inkW) / 2;
  const top = (cell - inkH) / 2;
  const base = ctx.getTransform();
  let turned = false;
  // Thin ink on a light page looks fainter than the same light on a dark one.
  const weight = isDay() ? 0.6 : 1;

  for (let i = 0; i < p.count; i++) {
    const a = p.alpha[i];
    if (a <= 0.008) continue;

    const g = p.glyph[i];
    const sx = (g % cols) * cell + left;
    const sy = ((g / cols) | 0) * cell + top;
    const w = BASE_SIZE * p.scale[i] * INK_W;
    const h = BASE_SIZE * p.scale[i] * INK_H;

    ctx.globalAlpha = a > 1 ? 1 : a ** weight;
    const tone = isHot(p.heat[i], p.seed[i])
      ? flake(p.seed[i], p.x[i], p.y[i], p.rot[i])
      : -1;
    const { canvas } = hot[tone] ?? atlas;

    const rot = p.rot[i];
    if (rot > 0.002 || rot < -0.002) {
      // Much cheaper than save, rotate and restore.
      const cos = Math.cos(rot) * base.a;
      const sin = Math.sin(rot) * base.a;
      ctx.setTransform(cos, sin, -sin, cos, p.x[i] * base.a + base.e, p.y[i] * base.a + base.f);
      ctx.drawImage(canvas, sx, sy, inkW, inkH, -w / 2, -h / 2, w, h);
      turned = true;
    } else {
      if (turned) {
        ctx.setTransform(base);
        turned = false;
      }
      ctx.drawImage(
        canvas,
        sx,
        sy,
        inkW,
        inkH,
        p.x[i] - w / 2,
        p.y[i] - h / 2,
        w,
        h
      );
    }
  }

  if (turned) ctx.setTransform(base);
  ctx.globalAlpha = 1;
}
