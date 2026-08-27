import { useCallback, useEffect, useRef } from "react";
import { subscribe } from "./glyph/ticker";

/**
 * Characters used while a label is unresolved. Deliberately mixed symbols and
 * digits rather than A-Z: letters read as words, and a half-word looks like a
 * typo. Symbols read as unresolved data.
 */
const NOISE = "#%&0578?*+=/\\<>{}[]$@";

const DURATION = 950;
/** Fraction of the duration spent staggering the per-character resolve. */
const STAGGER = 0.62;

/**
 * Decode-on-hover for a text node.
 *
 * Writes straight to `textContent` on a ref instead of going through React
 * state: a scramble is roughly 57 frames, and pushing 57 renders per hover
 * through the reconciler for a five-item nav is wasted work.
 *
 * Characters resolve left to right, echoing the loading wavefront. Because the
 * utility face is monospaced and every replacement is a single character, the
 * advance width never changes and the nav cannot shift.
 */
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
        // Each character has its own resolve point, spread across STAGGER.
        const resolveAt = (i / len) * STAGGER;
        const local = (t - resolveAt) / (1 - STAGGER);
        out +=
          local >= 1
            ? ch
            : NOISE[(Math.random() * NOISE.length) | 0];
      }

      el.textContent = out;
    },
    [text]
  );

  const start = useCallback(() => {
    if (stop.current) return; // already decoding
    startedAt.current = performance.now();
    stop.current = subscribe(tick);
  }, [tick]);

  useEffect(
    () => () => {
      stop.current?.();
      stop.current = null;
    },
    []
  );

  return { ref, start };
}
