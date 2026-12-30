import type { Sheet } from "../glyph/sheet";
import { ink, paper } from "../theme";

/** How dark the paper gets towards the spine. As in .bpage::after. */
const SPINE = [0.16, 0.085, 0.04, 0.012, 0];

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
  if (rules && content) {
    const style = getComputedStyle(content);
    const step = parseFloat(style.lineHeight);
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

  pen.textBaseline = "alphabetic";
  const range = document.createRange();
  for (const el of page.querySelectorAll<HTMLElement>("*")) {
    if (el instanceof HTMLCanvasElement) continue;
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
          const rects = range.getClientRects();
          const box: DOMRect | undefined = rects[rects.length - 1];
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
}
