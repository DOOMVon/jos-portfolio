import { useSyncExternalStore } from "react";

export interface Letter {
  char: string;
  x: number;
  y: number;
  size: number;
}

/** What the landing and the finale can do to the header. */
export interface HeaderHandle {
  /** Height of the line in the viewport, or null while the links are folded away. */
  line: () => number | null;
  /** Every letter that is showing. */
  letters: () => Letter[];
  /** Bends the line. Negative speed is upwards. */
  pull: (x: number, speed: number) => void;
  knock: (x: number, power: number) => void;
  shake: (x: number, power: number) => void;
  restore: () => void;
}

const counts = new Map<string, string>();
const listeners = new Set<() => void>();

/** Lets a section show its position, such as "05 / 13", in the header. */
export function setCount(section: string, text: string): void {
  if (counts.get(section) === text) return;
  counts.set(section, text);
  for (const notify of listeners) notify();
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

export function useCount(section: string): string {
  return useSyncExternalStore(
    subscribe,
    () => counts.get(section) ?? "",
    () => ""
  );
}
