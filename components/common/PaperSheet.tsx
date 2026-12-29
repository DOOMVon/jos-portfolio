"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { CLOSE_MS, OPEN_MS, AssembleBehaviour } from "@/lib/glyph/behaviours/assemble";
import type { Spot } from "@/lib/glyph/behaviours/card";
import { GlyphSurface } from "@/lib/glyph/surface";
import { createLoop } from "@/lib/glyph/ticker";
import { ink, token } from "@/lib/theme";

/** Lays `el` over `to` without changing its layout. */
function over(el: Element, to: { x: number; y: number; w: number; h: number }): string {
  const box = el.getBoundingClientRect();
  const dx = to.x - (box.left + box.width / 2);
  const dy = to.y - (box.top + box.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${to.w / box.width}, ${to.h / box.height})`;
}

const centred = ({ left, top, width: w, height: h }: DOMRect) => ({
  x: left + w / 2,
  y: top + h / 2,
  w,
  h,
});

/**
 * A sheet of paper that grows out of `card` and folds back into it.
 * Anything inside marked `data-travel` flies over from the card as well.
 */
export function PaperSheet({
  label,
  name,
  card,
  letters,
  lettersNow,
  lettersFrom,
  onClosed,
  reducedMotion,
  children,
}: {
  label: string;
  name: string;
  card: HTMLElement;
  /** Where the title was printed when this opened, and where it goes back to. */
  letters: Spot[];
  lettersNow: () => Spot[];
  /** The colour the title is printed in outside, if not ink. */
  lettersFrom?: string;
  onClosed: () => void;
  reducedMotion: boolean;
  children: ReactNode;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const surfaceRef = useRef<GlyphSurface | null>(null);
  const behaviourRef = useRef<AssembleBehaviour | null>(null);
  const closingRef = useRef(false);
  const watchRef = useRef(() => {});

  const [revealed, setRevealed] = useState(reducedMotion);
  const [flipped, setFlipped] = useState(reducedMotion);

  /** Moves the sheet and the title between the card and the popup. */
  const travel = useCallback(
    (back: boolean, title: Spot[]) => {
      const sheet = sheetRef.current;
      const heading = titleRef.current;
      if (!sheet || !heading) return;
      const options: KeyframeAnimationOptions = {
        duration: back ? CLOSE_MS : OPEN_MS,
        easing: token(back ? "--ease-inout" : "--ease-out", "ease-out"),
        fill: "both",
      };
      const go = (el: Element, transform: string, color?: string) => {
        const ends: Keyframe[] = [{ transform }, { transform: "none" }];
        if (color) {
          ends[0].color = color;
          ends[1].color = ink();
        }
        el.animate(back ? ends.reverse() : ends, options);
      };
      const from = centred(card.getBoundingClientRect());
      go(sheet, over(sheet, from));
      panelRef.current
        ?.querySelectorAll("[data-travel]")
        .forEach((el) => go(el, over(el, from)));
      const size = parseFloat(getComputedStyle(heading).fontSize);
      heading.querySelectorAll("span").forEach((letter, i) => {
        const spot = title[i];
        if (!spot) return;
        const { width, height } = letter.getBoundingClientRect();
        const scale = spot.size / size;
        go(
          letter,
          over(letter, { x: spot.x, y: spot.y, w: width * scale, h: height * scale }),
          lettersFrom
        );
      });
    },
    [card, lettersFrom]
  );

  useLayoutEffect(() => {
    if (reducedMotion) return;
    travel(false, letters);
    setFlipped(true);
  }, [reducedMotion, travel, letters]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panelRef.current?.focus({ preventScroll: true });
    return () => opener?.focus({ preventScroll: true });
  }, []);

  const requestClose = useCallback(() => {
    const surface = surfaceRef.current;
    const behaviour = behaviourRef.current;
    if (reducedMotion || !surface || !behaviour) {
      onClosed();
      return;
    }
    if (closingRef.current) return;
    closingRef.current = true;
    panelRef.current?.scrollTo({ top: 0 });
    setRevealed(false);
    setFlipped(false);
    travel(true, lettersNow());
    const { left: x, top: y, width: w, height: h } = card.getBoundingClientRect();
    behaviour.close(surface, performance.now(), { x, y, w, h });
    surface.run();
    watchRef.current();
  }, [card, lettersNow, onClosed, reducedMotion, travel]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
      if (e.key === "Tab") {
        const panel = panelRef.current;
        if (!panel) return;
        e.preventDefault();
        const stops = [
          panel,
          ...panel.querySelectorAll<HTMLElement>("button, a[href]"),
        ];
        const at = stops.indexOf(document.activeElement as HTMLElement);
        const step = e.shiftKey ? -1 : 1;
        stops[(Math.max(0, at) + step + stops.length) % stops.length].focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestClose]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const panel = panelRef.current;
    if (reducedMotion || !canvas || !panel) return;

    const surface = new GlyphSurface(canvas, { capacity: 2600, color: ink() });
    const behaviour = new AssembleBehaviour();
    surface.mount();
    surface.setBehaviour(behaviour);
    surfaceRef.current = surface;
    behaviourRef.current = behaviour;

    const { left: x, top: y, width: w, height: h } = card.getBoundingClientRect();
    behaviour.open(
      surface,
      Array.from(panel.querySelectorAll<HTMLElement>("[data-glyph-target]")),
      { x, y, w, h },
      performance.now()
    );
    surface.run();

    const watch = createLoop(() => {
      if (behaviour.textReveal > 0.2 && !closingRef.current) setRevealed(true);
      if (behaviour.state === "open") {
        surface.stop();
        watch.sleep();
      }
      if (behaviour.state === "idle") {
        watch.sleep();
        onClosed();
      }
    });
    watchRef.current = watch.wake;
    watch.wake();
    return () => {
      watch.sleep();
      surface.destroy();
      surfaceRef.current = null;
      behaviourRef.current = null;
    };
  }, [reducedMotion, card, onClosed]);

  // In a portal so Works cannot paint over it.
  return createPortal(
    <div
      className="overlay"
      data-flipped={flipped}
      onPointerDown={(event) => {
        // Until the text is there, a second click belongs to a double click on the card.
        if (!revealed || panelRef.current?.contains(event.target as Node)) return;
        requestClose();
      }}
    >
      <canvas ref={canvasRef} className="overlay__canvas" aria-hidden="true" />
      <div className="overlay__frame">
        <div ref={sheetRef} className="overlay__sheet" aria-hidden="true" />

        <div
          ref={panelRef}
          className="overlay__panel"
          data-revealed={revealed}
          role="dialog"
          aria-modal="true"
          aria-label={name}
          tabIndex={-1}
        >
          <div className="overlay__head">
            <h2 ref={titleRef} className="overlay__title" aria-label={name}>
              {label.split(" ").map((word, i) => (
                <Fragment key={i}>
                  {i > 0 ? " " : null}
                  {[...word].map((letter, k) => (
                    <span key={k} aria-hidden="true">
                      {letter}
                    </span>
                  ))}
                </Fragment>
              ))}
            </h2>
            <button type="button" className="overlay__close" onClick={requestClose}>
              CLOSE
            </button>
          </div>
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
}
