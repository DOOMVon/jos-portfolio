import { Sheet } from "../glyph/sheet";
import { ink } from "../theme";

/** Where the reader holds the outer edge of a page. Measured from the top of the spine. */
export interface Pull {
  x: number;
  y: number;
  /** Height on the edge where it was picked up. */
  grip: number;
}

const SLICE = 3;
const SHADOW = "8 8 6";

type Point = [number, number];

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** The page is sewn in, so a point on it can never get further from the spine. */
function sewn({ x, y, grip }: Pull, w: number, h: number): Point {
  for (const end of [0, h]) {
    const most = Math.hypot(w, grip - end);
    const d = Math.hypot(x, y - end);
    if (d > most) {
      x *= most / d;
      y = end + ((y - end) * most) / d;
    }
  }
  return [x, y];
}

/** The path a page takes when it turns by itself, 0 to 1. */
export function pullAt(t: number, w: number, h: number): Pull {
  const a = Math.PI * t;
  return { x: Math.cos(a) * w, y: h - Math.sin(a) * h * 0.2, grip: h };
}

/** Fills the part of the page on one side of a line across it. */
function part(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  along: (p: Point) => number,
  beyond: boolean
): void {
  const corners: Point[] = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
  ctx.beginPath();
  corners.forEach((from, i) => {
    const to = corners[(i + 1) % 4];
    const a = along(from);
    const b = along(to);
    if (a > 0 === beyond) ctx.lineTo(...from);
    if (a > 0 !== b > 0) {
      const t = a / (a - b);
      ctx.lineTo(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t);
    }
  });
  ctx.fill();
}

/** Draws one page bent around a cylinder. The corner follows the hand that pulls it. */
export class Curl {
  private band = new Sheet();
  private bend = new Sheet();

  /** The spine is at 0 and the page runs to `w`. `scale` is pixels per CSS pixel. */
  draw(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    scale: number,
    front: HTMLCanvasElement,
    back: HTMLCanvasElement,
    pull: Pull
  ): void {
    const [px, py] = sewn(pull, w, h);
    const dx = w - px;
    const dy = pull.grip - py;
    const d = Math.hypot(dx, dy);
    if (d < 0.6) {
      ctx.drawImage(front, 0, 0, w, h);
      return;
    }
    // `s` runs along the pull, and the bend lies across it.
    const ux = dx / d;
    const uy = dy / d;
    const angle = Math.atan2(uy, ux);
    const middle = ux * w + uy * pull.grip - d / 2;
    const spine = Math.max(0, uy * h);
    const radius = clamp(
      Math.min(w * 0.13, (0.9 * d) / Math.PI, ((middle - spine) * 2) / Math.PI),
      0,
      w
    );
    const fold = middle - (Math.PI * radius) / 2;
    const flat = fold + Math.PI * radius;
    const lift = Math.min(1, d / (w * 0.4)) * Math.min(1, (2 * w - d) / (w * 0.4));
    const s = ([x, y]: Point) => ux * x + uy * y;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    ctx.rotate(angle);
    this.shade(ctx, fold + radius, w * 0.16 * lift, 0.34 * lift, w + h);
    ctx.restore();

    const printed = (image: HTMLCanvasElement) => {
      const pattern = ctx.createPattern(image, "no-repeat");
      pattern?.setTransform(
        new DOMMatrix([w / image.width, 0, 0, h / image.height, 0, 0])
      );
      return pattern ?? ink();
    };
    ctx.fillStyle = printed(front);
    part(ctx, w, h, (p) => s(p) - fold - 0.4, false);

    if (radius > 0.5) {
      this.curve(ctx, w, h, scale, front, back, angle, fold, radius, lift);
    }

    // The outer edge, as it lies after the bend, throws a shadow ahead of itself.
    const land = ([x, y]: Point): Point => {
      const over = 2 * fold + Math.PI * radius - 2 * (ux * x + uy * y);
      return [x + ux * over, y + uy * over];
    };
    // The stretch of that edge which already lies flat.
    const from = uy > 0.001 ? clamp((flat - ux * w) / uy, 0, h) : 0;
    const to = uy < -0.001 ? clamp((flat - ux * w) / uy, 0, h) : h;
    const [ex, ey] = land([w, 0]);
    const [fx, fy] = land([w, h]);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-w, 0, w * 2, h);
    ctx.clip();
    ctx.translate(ex, ey);
    ctx.rotate(Math.atan2(fy - ey, fx - ex) + Math.PI / 2);
    ctx.beginPath();
    ctx.scale(1, -1);
    ctx.rect(0, from, 40, to - from);
    ctx.clip();
    this.shade(ctx, 0, 30 * lift + 1, 0.2 * lift, h);
    ctx.restore();

    ctx.save();
    // Mirrored in the bend.
    const turn = 2 * fold + Math.PI * radius;
    ctx.transform(
      1 - 2 * ux * ux,
      -2 * ux * uy,
      -2 * ux * uy,
      1 - 2 * uy * uy,
      ux * turn,
      uy * turn
    );
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.fillStyle = printed(back);
    part(ctx, w, h, ([x, y]) => s([w - x, y]) - flat + 0.4, true);
    ctx.restore();

    // A fine edge, or paper on paper would have no outline.
    const rim: Point[] = [
      [w, from],
      [w, to],
    ];
    if (from === 0) rim.unshift([clamp(flat / ux, 0, w), 0]);
    if (to === h) rim.push([clamp((flat - uy * h) / ux, 0, w), h]);
    ctx.beginPath();
    for (const point of rim) ctx.lineTo(...land(point));
    ctx.strokeStyle = `rgb(${SHADOW} / ${(0.2 * lift).toFixed(3)})`;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  /** A shadow that starts at `x` and fades over `reach`. */
  private shade(
    ctx: CanvasRenderingContext2D,
    x: number,
    reach: number,
    strength: number,
    size: number
  ): void {
    if (reach < 0.5) return;
    const fade = ctx.createLinearGradient(x, 0, x + reach, 0);
    for (let i = 0; i <= 6; i++) {
      const left = (1 - i / 6) ** 2 * strength;
      fade.addColorStop(i / 6, `rgb(${SHADOW} / ${left.toFixed(3)})`);
    }
    ctx.fillStyle = fade;
    ctx.fillRect(x, -size, reach, size * 2);
  }

  /** The rounded part. Both sides are laid out straight first, then squeezed in slices. */
  private curve(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    scale: number,
    front: HTMLCanvasElement,
    back: HTMLCanvasElement,
    angle: number,
    fold: number,
    radius: number,
    lift: number
  ): void {
    const { band, bend } = this;
    if (!band.pen || !bend.pen) return;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const across = [0, -sin * w, cos * h, -sin * w + cos * h];
    const top = Math.min(...across) - 1;
    const tall = Math.max(...across) + 1 - top;
    const arc = (Math.PI * radius) / 2;
    const high = Math.ceil(tall * scale);
    // One size for the whole turn, so nothing is allocated on the way.
    const most = Math.ceil((Math.hypot(w, h) + 2) * scale);
    band.resize(Math.ceil((w * 0.13 * Math.PI) / 2 + 2) * scale, most);
    bend.resize(Math.ceil(w * 0.13 + 2) * scale, most);
    bend.pen.setTransform(1, 0, 0, 1, 0, 0);
    bend.pen.clearRect(0, 0, bend.canvas.width, high);

    const slices = Math.max(3, Math.round(arc / SLICE));
    for (let side = 0; side < 2; side++) {
      const pen = band.pen;
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.globalCompositeOperation = "source-over";
      pen.clearRect(0, 0, band.canvas.width, high);
      pen.setTransform(scale, 0, 0, scale, 0, 0);
      pen.translate(-fold - side * arc, -top);
      pen.rotate(-angle);
      if (side) {
        pen.translate(w, 0);
        pen.scale(-1, 1);
      }
      pen.drawImage(side ? back : front, 0, 0, w, h);

      const light = pen.createLinearGradient(0, 0, arc * scale, 0);
      for (let i = 0; i <= 8; i++) {
        const turned = Math.sin(((side + i / 8) * Math.PI) / 2);
        const dark = side ? 0.27 * turned ** 2 : 0.3 * turned ** 3;
        const shown = dark * Math.min(1, lift * 1.6);
        light.addColorStop(i / 8, `rgb(${SHADOW} / ${shown.toFixed(3)})`);
      }
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.globalCompositeOperation = "source-atop";
      pen.fillStyle = light;
      pen.fillRect(0, 0, arc * scale, high);

      for (let i = 0; i < slices; i++) {
        const x0 = Math.sin(((side + i / slices) * Math.PI) / 2) * radius * scale;
        const x1 = Math.sin(((side + (i + 1) / slices) * Math.PI) / 2) * radius * scale;
        const wide = (arc * scale) / slices;
        bend.pen.save();
        bend.pen.translate(x0, 0);
        bend.pen.scale(x1 < x0 ? -1 : 1, 1);
        const room = Math.abs(x1 - x0) + 0.6;
        bend.pen.drawImage(band.canvas, i * wide, 0, wide, high, 0, 0, room, high);
        bend.pen.restore();
      }
    }

    ctx.save();
    ctx.rotate(angle);
    const wide = radius + 1;
    ctx.drawImage(bend.canvas, 0, 0, wide * scale, high, fold, top, wide, high / scale);
    ctx.restore();
  }
}
