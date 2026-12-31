import { leafSheet } from "../foil";
import { Sheet } from "../glyph/sheet";
import { accent, ink, paper } from "../theme";

/** How dark the paper gets towards the spine. As in .bpage::after. */
const SPINE = [0.16, 0.085, 0.04, 0.012, 0];
/** How a post that is too long ends: lines from the lower edge, and how visible they are. */
const ENDING = [
  [0, 0],
  [0.5, 0.12],
  [1.2, 0.5],
  [1.9, 0.88],
  [2.4, 1],
];
const FADED = 2.4;

let veil: Sheet | null = null;

/** The marker over a sentence, as far as it has come. */
function highlight(
  pen: CanvasRenderingContext2D,
  el: HTMLElement,
  style: CSSStyleDeclaration,
  left: number,
  top: number
): void {
  const lines = [...el.getClientRects()];
  const all = lines.reduce((sum, { width }) => sum + width, 0);
  const [across, down] = style.backgroundSize
    .split(" ")
    .map((v) => parseFloat(v) / 100);
  const foil = leafSheet();
  let done = 0;
  for (const line of lines) {
    const width = Math.min(all * across - done, line.width);
    if (width <= 0) return;
    const height = line.height * down;
    const x = line.left - left;
    const y = line.top - top + (line.height - height) / 2;
    if (foil) {
      const part = foil.naturalWidth / all / across;
      pen.drawImage(
        foil,
        done * part,
        0,
        width * part,
        foil.naturalHeight,
        x,
        y,
        width,
        height
      );
    } else {
      pen.fillStyle = accent();
      pen.fillRect(x, y, width, height);
    }
    done += width;
  }
}

/** Draws a page of the notebook as it stands, so it can be bent. */
export function snapshot(page: HTMLElement, sheet: Sheet, scale: number): void {
  const { width: w, height: h, left, top } = page.getBoundingClientRect();
  sheet.resize(Math.round(w * scale), Math.round(h * scale));
  const { pen } = sheet;
  if (!pen) return;
  pen.setTransform(scale, 0, 0, scale, 0, 0);
  pen.globalAlpha = 1;
  pen.fillStyle = paper();
  pen.fillRect(0, 0, w, h);

  const rules = page.querySelector<HTMLElement>("[data-rules]");
  const content = page.querySelector<HTMLElement>("[data-content]");
  let step = 0;
  if (rules && content) {
    const style = getComputedStyle(content);
    step = parseFloat(style.lineHeight);
    const first = rules.getBoundingClientRect().top - top;
    const offset = step * 0.5 + parseFloat(style.fontSize) * 0.375;
    pen.fillStyle = ink();
    pen.globalAlpha = 0.14;
    for (let y = first + (offset % step); y < h + step; y += step) {
      pen.fillRect(0, y - 1, w, 1);
    }
  }

  pen.globalAlpha = 1;
  for (const canvas of page.querySelectorAll("canvas")) {
    if (canvas.width > 1) pen.drawImage(canvas, 0, 0, w, h);
  }

  const dip = pen.createLinearGradient(0, 0, w * 0.09, 0);
  SPINE.forEach((dark, i) => {
    dip.addColorStop(i / (SPINE.length - 1), `rgb(8 8 6 / ${dark})`);
  });
  pen.save();
  if (page.dataset.side === "left") {
    pen.translate(w, 0);
    pen.scale(-1, 1);
  }
  pen.fillStyle = dip;
  pen.fillRect(0, 0, w * 0.09, h);
  pen.restore();

  // Text that fades out needs a sheet of its own, or the paper would fade with it.
  const long = page.querySelector<HTMLElement>('[data-over="true"] > .bpage__text');
  const apart = long ? (veil ??= new Sheet()) : null;
  apart?.resize(sheet.canvas.width, sheet.canvas.height);
  apart?.pen?.setTransform(scale, 0, 0, scale, 0, 0);
  apart?.pen?.clearRect(0, 0, w, h);

  const range = document.createRange();
  for (const el of page.querySelectorAll<HTMLElement>("*")) {
    if (el instanceof HTMLCanvasElement) continue;
    const pen = (long?.contains(el) && apart?.pen) || sheet.pen;
    if (!pen) continue;
    pen.textBaseline = "alphabetic";
    const style = getComputedStyle(el);
    const line = parseFloat(style.borderTopWidth);
    if (line > 0 && style.borderTopStyle === "solid") {
      const box = el.getBoundingClientRect();
      if (box.width > 0) {
        pen.fillStyle = ink();
        pen.fillStyle = style.borderTopColor;
        pen.fillRect(box.left - left, box.top - top, box.width, line);
      }
    }
    if (el.localName === "mark") highlight(pen, el, style, left, top);
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !node.nodeValue?.trim()) continue;
      pen.fillStyle = ink();
      pen.fillStyle = style.color;
      pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      if ("letterSpacing" in pen) pen.letterSpacing = style.letterSpacing;
      const metrics = pen.measureText("H");
      const rise =
        metrics.fontBoundingBoxAscent /
        (metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent);
      const text = node.nodeValue;
      const pressed = el.getAttribute("aria-pressed") === "true";
      if (pressed || style.textDecorationLine === "underline") {
        range.selectNodeContents(el);
        const under = parseFloat(style.fontSize) * (pressed ? 0.62 : 0.24);
        const ink = pen.fillStyle;
        if (!pressed) pen.fillStyle = style.textDecorationColor;
        for (const box of range.getClientRects()) {
          const y = box.top - top + box.height * rise + under;
          pen.fillRect(box.left - left, Math.round(y), box.width, 1);
        }
        pen.fillStyle = ink;
      }
      for (const { index, 0: word } of text.matchAll(/\S+/g)) {
        range.setStart(node, index);
        range.setEnd(node, index + word.length);
        const boxes = range.getClientRects();
        if (boxes.length === 1) {
          const [box] = boxes;
          pen.fillText(word, box.left - left, box.top - top + box.height * rise);
          continue;
        }
        // A word broken over two lines.
        let last: DOMRect | null = null;
        for (let i = 0; i < word.length; i++) {
          range.setStart(node, index + i);
          range.setEnd(node, index + i + 1);
          // The hyphen at the end of a line is reported with the letter on either side.
          const [first, next] = range.getClientRects();
          const box: DOMRect | undefined = next?.top > first?.top ? next : first;
          if (!box) continue;
          const y = box.top - top + box.height * rise;
          if (last && box.top > last.top + 2 && word[i - 1] !== "-") {
            pen.fillText("-", last.right - left, last.top - top + last.height * rise);
          }
          pen.fillText(word[i], box.left - left, y);
          last = box;
        }
      }
    }
  }

  if (!long || !apart?.pen) return;
  const end = long.getBoundingClientRect().bottom - top;
  const fade = apart.pen.createLinearGradient(0, end, 0, end - step * FADED);
  for (const [line, seen] of ENDING) {
    fade.addColorStop(line / FADED, `rgb(0 0 0 / ${seen})`);
  }
  apart.pen.globalCompositeOperation = "destination-in";
  apart.pen.fillStyle = fade;
  apart.pen.fillRect(0, 0, w, h);
  apart.pen.globalCompositeOperation = "source-over";
  pen.drawImage(apart.canvas, 0, 0, w, h);
}
