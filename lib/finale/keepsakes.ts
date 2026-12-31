import { Sheet } from "../glyph/sheet";
import { snapshot } from "../book/snapshot";
import { savedLines } from "../sketch/store";
import { ink, mono, paper, token } from "../theme";

const SLIPS = ["IDEA", "TANGGAP", "KEEP MOVING", "USAHAIN"];
const MAX_DPR = 1.5;
/** Room for the shadow around a picture, in pixels. */
const ROOM = 26;
const FRAME = 5;
const PAGES = 3;
/** How far something floats around its place, in pixels, and how far it turns. */
const DRIFT = 13;
const SWAY = 0.07;
/** The height of the header, in pixels. */
const HEAD = 78;
/** The share of its way that a page spends sliding out from under the cover. */
const SLIDE = 0.36;
/** How far that is, in pages. A little more than one, so it is clear of the cover. */
const CLEAR = 1.12;

export interface Ball {
  x: number;
  y: number;
  r: number;
}

/** A place on the stage where nothing may float, in pixels. */
export interface Quiet {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Something on the page that a keepsake can be made of. */
interface Source {
  name: string;
  /** Different as soon as the keepsake would look different. */
  look: string;
  make: () => Keepsake;
}

interface Keepsake {
  sheet: Sheet;
  /** The same in its first size, for as long as it is that big. */
  large: Sheet | null;
  w: number;
  h: number;
  /** Where it floats, on the stage. */
  hx: number;
  hy: number;
  /** Where it is, how big against its own size, and how it is turned. */
  x: number;
  y: number;
  size: number;
  turn: number;
  alpha: number;
  tilt: number;
  /** Which way it came in, and when. */
  fromX: number;
  fromY: number;
  enters: number;
  /** When the ball takes it, from 0 to 1. */
  leaves: number;
  /** The notebook it comes out of, on which side, and how wide a page is there. */
  book: HTMLElement | null;
  aside: boolean;
  pageW: number;
  /** The cover it is still under, on the stage. */
  under: DOMRect | null;
  vx: number;
  vy: number;
  spin: number;
  /** The size it reaches when it is thrown out. */
  grow: number;
  seed: number;
}

export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (v: number) => {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
};

/** Pictures, pages and words from the sections above, on their way into the ball. */
export class Keepsakes {
  items: Keepsake[] = [];
  private flying = false;
  private made = new Map<string, { look: string; item: Keepsake }>();

  /** Uses what the page has already loaded, so nothing is downloaded twice. */
  private sources(w: number): Source[] {
    const wide = w < 640 ? 104 : clamp(w * 0.12, 136, 300);
    const sources = new Map<string, Source>();
    const add = (name: string, make: () => Keepsake, ...looks: number[]) => {
      if (!sources.has(name)) {
        sources.set(name, { name, look: [w, ...looks].join(), make });
      }
    };

    Array.from(document.querySelectorAll<HTMLElement>(".bpage"))
      .filter((page) => page.querySelector("[data-content]") && page.offsetWidth > 0)
      .slice(-PAGES)
      .forEach((page) => {
        const { offsetWidth, offsetHeight, dataset } = page;
        const id = dataset.page ?? "";
        // What a visitor drew on it goes along, once the drawing is there.
        const ready = (page.querySelector("canvas")?.width ?? 0) > 1;
        const drawn = ready ? savedLines(id).flat().length : 0;
        add(id, () => this.page(page, wide), offsetWidth, offsetHeight, drawn);
      });
    for (const image of document.querySelectorAll<HTMLImageElement>(
      "img[data-keepsake]"
    )) {
      if (!image.complete || image.naturalWidth === 0) continue;
      const ratio = image.naturalHeight / image.naturalWidth;
      const width = ratio > 1 ? wide * 0.74 : wide;
      add(`picture ${image.dataset.keepsake}`, () =>
        this.framed(image, width, width * ratio, FRAME)
      );
    }
    for (const text of SLIPS) {
      add(`word ${text}`, () => this.slip(text, clamp(w * 0.0112, 13, 26)));
    }
    return Array.from(sources.values());
  }

  /** Makes one that is still missing. False once there is nothing left to make. */
  prepare(w: number): boolean {
    const { made } = this;
    const next = this.sources(w).find(
      ({ name, look }) => made.get(name)?.look !== look
    );
    if (next) made.set(next.name, { look: next.look, item: next.make() });
    return next !== undefined;
  }

  gather(w: number): void {
    while (this.prepare(w));
    this.items = this.sources(w).flatMap(({ name }) => this.made.get(name)?.item ?? []);
  }

  private page(page: HTMLElement, wide: number): Keepsake {
    const box = page.getBoundingClientRect();
    const width = wide * 0.92;
    const drawn = new Sheet();
    snapshot(page, drawn, (width * MAX_DPR) / box.width);
    const item = this.framed(drawn.canvas, width, (width * box.height) / box.width, 0);
    item.book = page.closest<HTMLElement>(".book");
    item.pageW = box.width;
    item.large = new Sheet();
    snapshot(page, item.large, Math.min(MAX_DPR, window.devicePixelRatio));
    return item;
  }

  private blank(w: number, h: number): Sheet {
    const sheet = new Sheet();
    sheet.resize(
      Math.ceil((w + ROOM * 2) * MAX_DPR),
      Math.ceil((h + ROOM * 2) * MAX_DPR)
    );
    const { pen } = sheet;
    if (!pen) return sheet;
    pen.setTransform(MAX_DPR, 0, 0, MAX_DPR, ROOM * MAX_DPR, ROOM * MAX_DPR);
    pen.shadowColor = `rgb(${token("--shadow-tint", "8 8 6")} / 0.6)`;
    pen.shadowBlur = 18 * MAX_DPR;
    pen.shadowOffsetY = 9 * MAX_DPR;
    pen.fillStyle = paper();
    pen.fillRect(0, 0, w, h);
    pen.shadowColor = "transparent";
    return sheet;
  }

  private framed(
    picture: CanvasImageSource,
    width: number,
    height: number,
    frame: number
  ): Keepsake {
    const w = width + frame * 2;
    const h = height + frame * 2;
    const sheet = this.blank(w, h);
    sheet.pen?.drawImage(picture, frame, frame, width, height);
    return this.keepsake(sheet, w, h);
  }

  private slip(text: string, size: number): Keepsake {
    const font = `600 ${size}px ${mono()}`;
    const probe = new Sheet().pen;
    if (probe) probe.font = font;
    const w = (probe?.measureText(text).width ?? 80) + size * 1.8;
    const h = size * 2.3;
    const sheet = this.blank(w, h);
    const { pen } = sheet;
    if (pen) {
      pen.fillStyle = ink();
      pen.font = font;
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.fillText(text, w / 2, h / 2 + size * 0.06);
    }
    return this.keepsake(sheet, w, h);
  }

  private keepsake(sheet: Sheet, w: number, h: number): Keepsake {
    return {
      sheet,
      large: null,
      w,
      h,
      book: null,
      aside: false,
      pageW: w,
      under: null,
      hx: 0,
      hy: 0,
      x: 0,
      y: 0,
      size: 1,
      turn: 0,
      alpha: 0,
      tilt: 0,
      fromX: 0,
      fromY: 0,
      enters: 0,
      leaves: 0,
      vx: 0,
      vy: 0,
      spin: 0,
      grow: 1,
      seed: Math.random(),
    };
  }

  /** Spreads them around the ball. The first quiet place is for the first sentence. */
  place(w: number, h: number, ball: Ball, quiet: Quiet[]): void {
    this.flying = false;
    const narrow = quiet[0].right > w * 0.6;
    this.items.forEach((item, i) => {
      const a = i * 2.39996 + 0.9;
      const far = 0.66 + 0.34 * ((i * 0.618) % 1);
      item.tilt = (item.seed - 0.5) * 0.5;
      // Half of the room it takes up, with all its moving about.
      const lean = Math.abs(item.tilt) + SWAY;
      const [c, s] = [Math.cos(lean), Math.sin(lean)];
      const wide = (item.w * c + item.h * s) / 2 + DRIFT;
      const high = (item.h * c + item.w * s) / 2 + DRIFT;
      const first = item.w * 0.4;
      const top = HEAD + high;
      const low = Math.max(top, h * 0.88);
      let x = clamp(ball.x + Math.cos(a) * w * 0.44 * far, first, w - first);
      let y = clamp(ball.y + Math.sin(a) * h * 0.38 * far, top, low);
      for (const q of quiet) {
        const free =
          x + wide <= q.left ||
          x - wide >= q.right ||
          y + high <= q.top ||
          y - high >= q.bottom;
        if (free) continue;
        const [nearest] = [
          { x, y: q.top - high },
          { x, y: q.bottom + high },
          { x: q.right + wide, y },
          { x: q.left - wide, y },
        ]
          .filter(
            (to) => to.x >= first && to.x <= w - first && to.y >= top && to.y <= low
          )
          .map((to) => ({ ...to, way: Math.abs(to.x - x) + Math.abs(to.y - y) }))
          .sort((one, other) => one.way - other.way);
        if (nearest) ({ x, y } = nearest);
      }
      item.hx = x;
      item.hy = y;
      item.fromX = Math.cos(a) * w * 0.7;
      item.fromY = h * (0.35 + 0.4 * item.seed);
      item.enters = item.book ? 0.02 + i * 0.12 : 0.2 + 0.35 * ((i * 0.382) % 1);
      // Never out through the spine, and on a phone there is only room below.
      item.aside = !narrow && i % 2 === 0;
      item.leaves = 0.14 + 0.6 * ((i * 0.7548) % 1);
    });
  }

  /**
   * `near` is how far the stage has come into the window, `pull` how far the ball has
   * grown. `top` is the edge of the stage in the window.
   */
  update(near: number, pull: number, time: number, ball: Ball, top: number): void {
    for (const item of this.items) {
      const { seed } = item;
      let x = item.hx + Math.sin(time * 0.42 + seed * 20) * DRIFT;
      let y = item.hy + Math.cos(time * 0.33 + seed * 31) * DRIFT * 0.85;
      let turn = item.tilt + Math.sin(time * 0.27 + seed * 9) * SWAY;
      let size = 1;
      let alpha = 1;

      const way = clamp((near - item.enters) / (item.book ? 0.66 : 0.5));
      const e = smooth(way);
      item.under = null;
      if (item.book) {
        if (way < 1) {
          const book = item.book.getBoundingClientRect();
          const cover = new DOMRect(
            book.right - item.pageW,
            book.top - top,
            item.pageW,
            book.height
          );
          const out = smooth(way / SLIDE) * CLEAR;
          const away = smooth((way - SLIDE * 0.86) / (1 - SLIDE * 0.86));
          const fromX = cover.x + cover.width * (0.5 + (item.aside ? out : 0));
          const fromY = cover.y + cover.height * (0.5 + (item.aside ? 0 : out));
          x = mix(fromX, x, away);
          y = mix(fromY, y, away) - Math.sin(away * Math.PI) * 50;
          size = mix(cover.width / item.w, 1, away);
          turn = turn * away + Math.sin(away * Math.PI) * (seed - 0.5) * 1.6;
          if (way < SLIDE) item.under = cover;
        }
        alpha = way > 0 ? 1 : 0;
      } else {
        x += item.fromX * (1 - e);
        y += item.fromY * (1 - e);
        alpha = smooth(e * 3);
      }

      const taken = smooth((pull - item.leaves) / 0.2);
      if (taken > 0) {
        const dx = x - ball.x;
        const dy = y - ball.y;
        const a = taken * taken * 2.3;
        const left = 1 - taken;
        x = ball.x + (dx * Math.cos(a) - dy * Math.sin(a)) * left;
        y = ball.y + (dx * Math.sin(a) + dy * Math.cos(a)) * left;
        size *= mix(1, 0.14, taken);
        turn += taken * taken * 4 * (seed > 0.5 ? 1 : -1);
        alpha *= 1 - smooth((taken - 0.76) / 0.22);
      }
      item.x = x;
      item.y = y;
      item.size = size;
      item.turn = turn;
      item.alpha = alpha;
    }
  }

  /** Throws everything back out of the ball. */
  burst(ball: Ball, speed: number): void {
    this.flying = true;
    this.items.forEach((item, i) => {
      const a = ((i + Math.random() * 0.8) / this.items.length) * Math.PI * 2;
      // Those that come closer to the glass are faster, and get bigger.
      const near = Math.random() ** 1.3;
      const v = speed * (0.2 + near * 1.1);
      item.x = ball.x;
      item.y = ball.y;
      item.vx = Math.cos(a) * v;
      item.vy = Math.sin(a) * v;
      item.spin = (item.seed - 0.5) * 18;
      item.size = 0.2;
      item.grow = 0.7 + near * 1.5;
      item.alpha = 1;
    });
  }

  fly(dt: number, w: number, h: number): void {
    if (!this.flying) return;
    let left = 0;
    for (const item of this.items) {
      item.x += item.vx * dt;
      item.y += item.vy * dt;
      item.turn += item.spin * dt;
      item.size += (item.grow - item.size) * Math.min(1, dt * 3.6);
      const out =
        item.x < -item.w ||
        item.x > w + item.w ||
        item.y < -item.h ||
        item.y > h + item.h;
      if (out) item.alpha = 0;
      else left++;
    }
    if (left === 0) this.flying = false;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const item of this.items) {
      const { sheet, large, under, w, h, x, y, size, turn, alpha } = item;
      if (alpha < 0.01) continue;
      ctx.save();
      if (under) {
        ctx.beginPath();
        ctx.rect(x - 4000, y - 4000, 8000, 8000);
        ctx.rect(under.x, under.y, under.width, under.height);
        ctx.clip("evenodd");
      }
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.scale(size, size);
      ctx.drawImage(
        sheet.canvas,
        -w / 2 - ROOM,
        -h / 2 - ROOM,
        w + ROOM * 2,
        h + ROOM * 2
      );
      if (large && size > MAX_DPR) ctx.drawImage(large.canvas, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
  }
}
