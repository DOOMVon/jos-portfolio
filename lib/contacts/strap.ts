import { token } from "../theme";

/** Pixels per millimetre in public/badge. */
const SHARP = 11.2;
const SLICE = 9;
const LETTER_MM = 5.4;

interface Line {
  x: Float32Array;
  y: Float32Array;
  count: number;
}

export function picture(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = src;
  return image.decode().then(() => image);
}

/** Between p1 and p2, on a curve through all four. */
const curve = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  0.5 *
  (2 * p1 +
    (p2 - p0) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
    (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);

/** Woven polyester with words printed on it, bent along a line. */
export class Strap {
  private tile = document.createElement("canvas");
  /** One repeat of the words, in pixels of the tile. */
  private repeat = 0;
  private px: number[] = [];
  private py: number[] = [];

  /** `print` is the weave the letters are made of, so the threads run through them too. */
  weave(cloth: HTMLImageElement, print: HTMLImageElement, text: string): void {
    const { tile } = this;
    const pen = tile.getContext("2d");
    if (!pen) return;
    const { naturalWidth: w, naturalHeight: h } = cloth;
    const font = `600 ${LETTER_MM * SHARP}px ${token("--font-display", "sans-serif")}`;
    const spaced = (on: CanvasRenderingContext2D) => {
      on.font = font;
      if ("letterSpacing" in on) on.letterSpacing = `${LETTER_MM * SHARP * 0.05}px`;
    };
    spaced(pen);
    const words = pen.measureText(text).width;
    this.repeat = Math.ceil((words + SHARP * 5) / h) * h;
    // Twice, so that no slice ever runs over the end.
    tile.width = w;
    tile.height = this.repeat * 2;
    const fill = (image: HTMLImageElement) => {
      pen.fillStyle = pen.createPattern(image, "repeat") ?? "";
      pen.fillRect(0, 0, tile.width, tile.height);
    };
    pen.save();
    spaced(pen);
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    for (const n of [0, 1]) {
      pen.setTransform(0, 1, -1, 0, w * 0.5, this.repeat * (n + 0.5));
      pen.fillText(text, 0, LETTER_MM * SHARP * 0.05);
    }
    pen.restore();
    pen.globalCompositeOperation = "source-in";
    fill(print);
    pen.globalCompositeOperation = "destination-over";
    fill(cloth);
    pen.globalCompositeOperation = "source-over";
  }

  /**
   * `twist` turns the lower end, in radians. `aside` moves the upper end over,
   * for the half of the loop that lies behind.
   */
  draw(
    ctx: CanvasRenderingContext2D,
    line: Line,
    width: number,
    twist: number,
    aside = 0,
    dim = 0
  ): void {
    const { tile, repeat, px, py } = this;
    if (repeat === 0) return;
    const { x, y, count } = line;
    const last = count - 1;
    px.length = py.length = 0;
    for (let i = 0; i < last; i++) {
      const [a, b, c, d] = [Math.max(0, i - 1), i, i + 1, Math.min(last, i + 2)];
      const steps = Math.max(
        1,
        Math.round(Math.hypot(x[c] - x[b], y[c] - y[b]) / SLICE)
      );
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        const over = Math.pow(1 - (i + t) / last, 1.35) * aside;
        px.push(curve(x[a], x[b], x[c], x[d], t) + over);
        py.push(curve(y[a], y[b], y[c], y[d], t));
      }
    }
    px.push(x[last]);
    py.push(y[last]);

    const base = ctx.getTransform();
    const grain = tile.width / width;
    // Measured from the lower end, so the words do not run when the strap stretches.
    let gone = 0;
    for (let i = px.length - 2; i >= 0; i--) {
      const dx = px[i + 1] - px[i];
      const dy = py[i + 1] - py[i];
      const long = Math.hypot(dx, dy);
      if (long < 0.01) continue;
      const share = i / px.length;
      const turn = twist * share * share;
      const cos = Math.cos(turn);
      const wide = width * Math.max(0.12, Math.abs(cos));
      ctx.setTransform(base);
      ctx.translate(px[i], py[i]);
      ctx.transform(dy / long, -dx / long, dx / long, dy / long, 0, 0);
      gone += long;
      let from = (-gone * grain) % repeat;
      if (from < 0) from += repeat;
      if (aside === 0) {
        ctx.drawImage(
          tile,
          0,
          from,
          tile.width,
          long * grain,
          -wide / 2,
          -0.4,
          wide,
          long + 0.8
        );
      } else {
        // The other half of the loop runs the other way.
        ctx.rotate(Math.PI);
        ctx.drawImage(
          tile,
          0,
          repeat - from,
          tile.width,
          long * grain,
          -wide / 2,
          -long - 0.4,
          wide,
          long + 0.8
        );
        ctx.rotate(-Math.PI);
      }
      // Satin: darker as it turns away, with one band where it catches the light.
      const shade = dim + (1 - cos) * 1.1 + Math.max(0, turn) * 0.25;
      if (shade > 0.01) {
        ctx.fillStyle = `rgb(${token("--shadow-tint", "8 8 6")} / ${Math.min(0.85, shade).toFixed(3)})`;
        ctx.fillRect(-wide / 2, -0.4, wide, long + 0.8);
      }
      const glint = Math.exp(-(((turn + 0.32) / 0.13) ** 2)) * 0.2 * (1 - dim);
      if (glint > 0.01) {
        ctx.fillStyle = token("--fg", "#f5f5f0");
        ctx.globalAlpha = glint;
        ctx.fillRect(-wide / 2, -0.4, wide, long + 0.8);
        ctx.globalAlpha = 1;
      }
    }
    ctx.setTransform(base);
  }
}
