"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { CLOSE_MS, OPEN_MS, AssembleBehaviour } from "@/lib/glyph/behaviours/assemble";
import type { Spot } from "@/lib/glyph/behaviours/card";
import { GlyphSurface } from "@/lib/glyph/surface";
import { createLoop } from "@/lib/glyph/ticker";
import { ink, token } from "@/lib/theme";
import { printedTitle, type Opening } from "./InfoBlock";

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

export function InfoOverlay({
  opening,
  onClosed,
  reducedMotion,
}: {
  opening: Opening;
  onClosed: () => void;
  reducedMotion: boolean;
}) {
  const { block, card } = opening;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const surfaceRef = useRef<GlyphSurface | null>(null);
  const behaviourRef = useRef<AssembleBehaviour | null>(null);
  const closingRef = useRef(false);
  const watchRef = useRef(() => {});

  const [revealed, setRevealed] = useState(reducedMotion);
  const [flipped, setFlipped] = useState(false);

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
      const go = (el: Element, transform: string) => {
        const ends = [{ transform }, { transform: "none" }];
        el.animate(back ? ends.reverse() : ends, options);
      };
      go(sheet, over(sheet, centred(card.getBoundingClientRect())));
      const size = parseFloat(getComputedStyle(heading).fontSize);
      heading.querySelectorAll("span").forEach((letter, i) => {
        const spot = title[i];
        if (!spot) return;
        const { width, height } = letter.getBoundingClientRect();
        const scale = spot.size / size;
        go(
          letter,
          over(letter, { x: spot.x, y: spot.y, w: width * scale, h: height * scale })
        );
      });
    },
    [card]
  );

  useLayoutEffect(() => {
    if (reducedMotion) return;
    travel(false, opening.title);
    setFlipped(true);
  }, [reducedMotion, travel, opening.title]);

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
    travel(true, printedTitle(card));
    const { left: x, top: y, width: w, height: h } = card.getBoundingClientRect();
    behaviour.close(surface, performance.now(), { x, y, w, h });
    surface.run();
    watchRef.current();
  }, [card, onClosed, reducedMotion, travel]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
      if (e.key === "Tab") {
        e.preventDefault();
        const close = closeRef.current;
        if (document.activeElement === close) panelRef.current?.focus();
        else close?.focus();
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
          aria-label={block.title}
          tabIndex={-1}
        >
          <div className="overlay__head">
            <h2 ref={titleRef} className="overlay__title" aria-label={block.title}>
              {block.label.split(" ").map((word, i) => (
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
            <button
              ref={closeRef}
              type="button"
              className="overlay__close"
              onClick={requestClose}
            >
              CLOSE
            </button>
          </div>
          <div className="overlay__content">
            {block.entries.map((entry, i) => {
              if (entry.kind === "paragraph") {
                return (
                  <p className="overlay__body" key={i} data-glyph-target>
                    {entry.text}
                  </p>
                );
              }
              if (entry.kind === "service") {
                return (
                  <div className="service" key={i}>
                    <span className="service__number" data-glyph-target>
                      {entry.number}
                    </span>
                    <div className="service__content">
                      <h3 className="service__title" data-glyph-target>
                        {entry.title}
                      </h3>
                      <p className="overlay__body" data-glyph-target>
                        {entry.body}
                      </p>
                      {entry.stack ? (
                        <p className="service__stack" data-glyph-target>
                          {entry.stack}
                        </p>
                      ) : null}
                    </div>
                  </div>
                );
              }
              return (
                <div className="tech" key={i}>
                  <span className="tech__category" data-glyph-target>
                    {entry.category}
                  </span>
                  <p className="tech__items" data-glyph-target>
                    {entry.items}
                  </p>
                  {entry.note ? (
                    <p className="tech__note" data-glyph-target>
                      {entry.note}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
