import { useCallback, useSyncExternalStore } from "react";

const queries = new Map<string, MediaQueryList>();

function query(text: string): MediaQueryList {
  let mq = queries.get(text);
  if (!mq) {
    mq = window.matchMedia(text);
    queries.set(text, mq);
  }
  return mq;
}

export function useMediaQuery(text: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      const mq = query(text);
      mq.addEventListener("change", notify);
      return () => mq.removeEventListener("change", notify);
    },
    [text]
  );
  return useSyncExternalStore(
    subscribe,
    () => query(text).matches,
    () => false
  );
}

const REDUCED = "(prefers-reduced-motion: reduce)";

export const useReducedMotion = () => useMediaQuery(REDUCED);
export const prefersReducedMotion = () => query(REDUCED).matches;

/** A busy page reports several changes at once, oldest first. Only the last is true now. */
export const inSight = (entries: IntersectionObserverEntry[]): boolean =>
  entries[entries.length - 1].isIntersecting;
