const KEY = "jo:sketch:v1";
/** Coordinates kept across all pages. The oldest lines go first. */
const LIMIT = 16000;

/** Lines per page, as x and y pairs from 0 to 1. */
let pages: Record<string, number[][]> | null = null;
let timer = 0;

export function savedLines(page: string): number[][] {
  if (!pages) {
    try {
      pages = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as typeof pages;
    } catch {
      pages = {};
    }
  }
  const lines = pages?.[page];
  return Array.isArray(lines) ? lines : [];
}

export function saveLines(page: string, lines: number[][]): void {
  savedLines(page);
  const next = { ...pages };
  delete next[page];
  if (lines.length > 0) next[page] = lines;
  pages = next;
  window.clearTimeout(timer);
  timer = window.setTimeout(write, 400);
}

function write(): void {
  const kept: Record<string, number[][]> = {};
  let room = LIMIT;
  for (const [page, lines] of Object.entries(pages ?? {}).reverse()) {
    kept[page] = lines.filter((line) => (room -= line.length) > 0);
  }
  try {
    window.localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // Private windows may refuse. The drawing still lasts until the page closes.
  }
}
