import { useCallback, useEffect, useRef } from "react";
import { subscribe } from "./glyph/ticker";

const NOISE = "#%&0578?*+=/\\<>{}[]$@";

const DURATION = 950;
const STAGGER = 0.62;

export function useScramble(text: string) {
  const ref = useRef<HTMLElement | null>(null);
  const startedAt = useRef(0);
  const stop = useRef<(() => void) | null>(null);

  const tick = useCallback(
    (now: number) => {
      const el = ref.current;
      if (!el) return;

      const t = (now - startedAt.current) / DURATION;

      if (t >= 1) {
        el.textContent = text;
        stop.current?.();
        stop.current = null;
        return;
      }

      const len = text.length;
      let out = "";

      for (let i = 0; i < len; i++) {
        const ch = text[i];
        if (ch === " ") {
          out += ch;
          continue;
        }
        const resolveAt = (i / len) * STAGGER;
        const local = (t - resolveAt) / (1 - STAGGER);
        out += local >= 1 ? ch : NOISE[(Math.random() * NOISE.length) | 0];
      }

      el.textContent = out;
    },
    [text]
  );

  const start = useCallback(() => {
    if (stop.current) return;
    startedAt.current = performance.now();
    stop.current = subscribe(tick);
  }, [tick]);

  // A new text also ends the scramble of the old one.
  useEffect(
    () => () => {
      stop.current?.();
      stop.current = null;
    },
    [text]
  );

  return { ref, start };
}
