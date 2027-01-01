const cache = new Map<string, string>();

export function token(name: string, fallback: string): string {
  const hit = cache.get(name);
  if (hit) return hit;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  if (!value) return fallback;
  cache.set(name, value);
  return value;
}

/** The two materials. They look the same in any light. */
export const ink = () => token("--ink", "#181816");
export const paper = () => token("--paper", "#f5f5f0");
/** What the page is printed in, and on. These two change with the light. */
export const front = () => token("--fg", "#f5f5f0");
export const back = () => token("--bg", "#181816");
export const gold = () => token("--gold", "#dcb844");
/** Gold letters on the page, from their shaded side to their glint. */
export const golds = () => [
  token("--accent-shade", "#c2982f"),
  token("--accent", "#dcb844"),
  token("--accent-light", "#fbee9c"),
];
export const mono = () => token("--font-utility", "monospace");

const KEY = "jo:light";
const listeners = new Set<() => void>();

export const isDay = (): boolean => document.documentElement.dataset.light === "day";

/** Calls back whenever the light changes. Returns how to stop that. */
export function onLight(notify: () => void): () => void {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

/** The bar of the browser on a phone has the colour of the page. */
export function tintBrowser(): void {
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", back());
}

export function setDay(day: boolean): void {
  if (day === isDay()) return;
  if (day) document.documentElement.dataset.light = "day";
  else delete document.documentElement.dataset.light;
  cache.clear();
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", back());
  for (const notify of listeners) notify();
}

export function keepLight(): void {
  try {
    window.localStorage.setItem(KEY, isDay() ? "day" : "night");
  } catch {
    // A private window. The choice lasts until the page closes.
  }
}

/** Whether someone has ever changed the light here. */
export function hasChosen(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

/** Runs before the first paint, so a page in daylight never flashes dark. */
export const LIGHT_SCRIPT = `try{if(localStorage.getItem("${KEY}")==="day")document.documentElement.dataset.light="day"}catch{}`;
