import { useSyncExternalStore } from "react";

const KEY = "jo:visit:v1";

/** What a visitor can do here that is worth counting. It never leaves the browser. */
type Deed = "balls" | "lines" | "booms";
type Tally = Record<Deed, number>;

const NONE: Tally = { balls: 0, lines: 0, booms: 0 };
const listeners = new Set<() => void>();
let tally: Tally | null = null;
let timer = 0;

function read(): Tally {
  if (tally) return tally;
  tally = NONE;
  try {
    const kept = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Partial<Tally>;
    const whole = (v: unknown) => Math.max(0, Math.floor(Number(v)) || 0);
    tally = {
      balls: whole(kept.balls),
      lines: whole(kept.lines),
      booms: whole(kept.booms),
    };
  } catch {
    // A private window, or something else wrote here.
  }
  return tally;
}

function write(): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(tally));
  } catch {
    // Counting still works until the page closes.
  }
}

export function did(deed: Deed): void {
  const now = read();
  tally = { ...now, [deed]: now[deed] + 1 };
  for (const notify of listeners) notify();
  window.clearTimeout(timer);
  timer = window.setTimeout(write, 300);
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

export const useTally = (): Tally => useSyncExternalStore(subscribe, read, () => NONE);
