"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AssembleBehaviour } from "@/lib/glyph/behaviours/assemble";
import { GlyphSurface } from "@/lib/glyph/surface";
import type { Block } from "@/lib/malvin/content";

/**
 * The information textbox.
 *
 * The panel's text is real DOM content from the start, laid out and measured
 * but held invisible, exactly as the landing page holds its hero during the
 * intro. The canvas samples that live text, assembles characters onto it from
 * the clicked block's footprint, then hands over as the type fades up.
 *
 * Closing reverses it: the text decomposes, the characters randomise, and the
 * field collapses back into the block's rectangle.
 *
 * The panel itself travels too. A FLIP transform maps the panel's final rect
 * back onto the card that was clicked, then releases to identity, so the card
 * geometry and its content transform together. Without it the characters
 * would fly while the box simply appeared, and the two halves of the
 * interaction would read as unrelated events.
 */
export function InfoOverlay({
  block,
  fromRect,
  onClosed,
  reducedMotion,
}: {
  block: Block;
  fromRect: DOMRect;
  onClosed: () => void;
  reducedMotion: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<GlyphSurface | null>(null);
  const behaviourRef = useRef<AssembleBehaviour | null>(null);
  const rafRef = useRef<number>(0);

  const [revealed, setRevealed] = useState(reducedMotion);
  const [flipped, setFlipped] = useState(false);

  /**
   * Transform that maps the panel's laid-out rect onto the originating card.
   * Measured after layout, applied before paint, then released.
   */
  useEffect(() => {
    if (reducedMotion) return;
    const panel = panelRef.current;
    if (!panel) return;

    const to = panel.getBoundingClientRect();
    if (to.width < 1 || to.height < 1) return;

    const sx = fromRect.width / to.width;
    const sy = fromRect.height / to.height;
    const dx = fromRect.left + fromRect.width / 2 - (to.left + to.width / 2);
    const dy = fromRect.top + fromRect.height / 2 - (to.top + to.height / 2);

    panel.style.transition = "none";
    panel.style.transform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;

    const id = requestAnimationFrame(() => {
      panel.style.transition = "";
      panel.style.transform = "";
      setFlipped(true);
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion]);

  // Close on Escape as well as outside click: the panel takes focus, and a
  // keyboard user needs a way out that is not a mouse target.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (reducedMotion) return;
    const canvas = canvasRef.current;
    const panel = panelRef.current;
    if (!canvas || !panel) return;

    const fg =
      getComputedStyle(document.documentElement).getPropertyValue("--fg").trim() ||
      "#f5f5f0";

    const surface = new GlyphSurface(canvas, { capacity: 2600, color: fg });
    const behaviour = new AssembleBehaviour();
    surface.mount();
    surface.setBehaviour(behaviour);
    surfaceRef.current = surface;
    behaviourRef.current = behaviour;

    const els = Array.from(
      panel.querySelectorAll<HTMLElement>("[data-glyph-target]")
    );

    behaviour.open(
      surface,
      els,
      {
        x: fromRect.left,
        y: fromRect.top,
        w: fromRect.width,
        h: fromRect.height,
      },
      performance.now()
    );
    surface.run();

    // Mirror the behaviour's text reveal onto the DOM without re-rendering
    // every frame: a class flip at the threshold is enough.
    const watch = () => {
      if (behaviour.textReveal > 0.2) setRevealed(true);
      if (behaviour.state === "idle") {
        onClosed();
        return;
      }
      rafRef.current = requestAnimationFrame(watch);
    };
    rafRef.current = requestAnimationFrame(watch);

    return () => {
      cancelAnimationFrame(rafRef.current);
      surface.destroy();
      surfaceRef.current = null;
      behaviourRef.current = null;
    };
    // fromRect is captured once on open by design.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion]);

  const requestClose = useCallback(() => {
    if (reducedMotion) {
      onClosed();
      return;
    }
    const s = surfaceRef.current;
    const b = behaviourRef.current;
    if (!s || !b) {
      onClosed();
      return;
    }
    setRevealed(false);
    setFlipped(false);

    // Send the panel back to the card as the characters come apart, so the
    // box and its contents arrive home together.
    const panel = panelRef.current;
    if (panel) {
      const to = panel.getBoundingClientRect();
      const sx = fromRect.width / to.width;
      const sy = fromRect.height / to.height;
      const dx = fromRect.left + fromRect.width / 2 - (to.left + to.width / 2);
      const dy = fromRect.top + fromRect.height / 2 - (to.top + to.height / 2);
      panel.style.transform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
    }

    b.close(s, performance.now());
    s.run();
  }, [fromRect, onClosed, reducedMotion]);

  return (
    <div
      className="overlay"
      data-flipped={flipped}
      onPointerDown={(event) => {
        // Only a click outside the panel closes it.
        if (panelRef.current?.contains(event.target as Node)) return;
        requestClose();
      }}
    >
      <canvas ref={canvasRef} className="overlay__canvas" aria-hidden="true" />

      <div
        ref={panelRef}
        className="overlay__panel"
        data-revealed={revealed}
        data-flipped={flipped}
        role="dialog"
        aria-modal="true"
        aria-label={block.title}
      >
        <p className="overlay__eyebrow" data-glyph-target>
          {block.label}
        </p>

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
  );
}
