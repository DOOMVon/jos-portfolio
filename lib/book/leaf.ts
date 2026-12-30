import { Sheet } from "../glyph/sheet";
import { paper } from "../theme";
import { Curl, type Pull } from "./curl";
import { snapshot } from "./snapshot";

const MAX_DPR = 1.5;
/** Seconds a frame may take before the page in the air gets less sharp. */
const SLOW = 0.028;
/** Room around the book for a lifted corner, in pixels. */
export const LEAF_BLEED = 60;

/** The one page that is in the air. */
export class Leaf {
  private ctx: CanvasRenderingContext2D | null;
  private front = new Sheet();
  private back = new Sheet();
  private curl = new Curl();
  private w = 0;
  private h = 0;
  private dpr = 1;
  private pace = 0.016;
  private twoSided = false;
  private held: HTMLElement | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d");
  }

  /** Reads both sides of a page. Does nothing if it is already in the air. */
  take(front: HTMLElement, back: HTMLElement | null): void {
    if (this.held === front) return;
    this.held = front;
    const { width: w, height: h } = front.getBoundingClientRect();
    this.w = w;
    this.h = h;
    const sharp = Math.min(MAX_DPR, window.devicePixelRatio || 1);
    this.dpr = this.pace > SLOW ? sharp * 0.6 : sharp;
    const { canvas, dpr } = this;
    const cw = Math.round((w * 2 + LEAF_BLEED * 2) * dpr);
    const ch = Math.round((h + LEAF_BLEED * 2) * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
      canvas.style.width = `${cw / dpr}px`;
      canvas.style.height = `${ch / dpr}px`;
    }
    snapshot(front, this.front, dpr);
    this.twoSided = back !== null;
    if (back) snapshot(back, this.back, dpr);
    else {
      const { canvas: blank, pen } = this.back;
      this.back.resize(this.front.canvas.width, this.front.canvas.height);
      if (!pen) return;
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.fillStyle = paper();
      pen.fillRect(0, 0, blank.width, blank.height);
    }
  }

  draw(pull: Pull, dt: number): void {
    this.pace += (dt - this.pace) * 0.2;
    const { ctx, canvas, w, h, dpr } = this;
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, (w + LEAF_BLEED) * dpr, LEAF_BLEED * dpr);
    this.curl.draw(ctx, w, h, dpr, this.front.canvas, this.back.canvas, pull);
    // Without a page on the left, a turned one leaves the book.
    canvas.style.opacity = this.twoSided
      ? "1"
      : String(Math.min(1, Math.max(0, (pull.x / w + 1) * 2.4)));
    canvas.style.visibility = "visible";
  }

  lay(): void {
    if (!this.held) return;
    this.held = null;
    this.canvas.style.visibility = "hidden";
  }
}
