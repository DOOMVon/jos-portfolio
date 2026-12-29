import type { Spot } from "./behaviours/card";

/** The centre of every letter of a line, relative to (left, top). */
export function spots(
  node: HTMLElement,
  text: string,
  left: number,
  top: number
): Spot[] {
  // A decode may be running. Its noise has other widths.
  if (node.textContent !== text) node.textContent = text;
  const letters = node.firstChild;
  if (!letters) return [];
  const size = parseFloat(getComputedStyle(node).fontSize);
  const range = document.createRange();
  return [...text].map((char, i) => {
    range.setStart(letters, i);
    range.setEnd(letters, i + 1);
    const box = range.getBoundingClientRect();
    return {
      char,
      x: box.left + box.width / 2 - left,
      y: box.top + box.height / 2 - top,
      size,
    };
  });
}

export const printedLetters = (line: Spot[]) => line.filter(({ char }) => char !== " ");
