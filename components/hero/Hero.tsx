"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useGlyph } from "@/components/glyph/GlyphContext";

/** How long a tap holds the decomposed state open on touch devices. */
const TOUCH_HOLD = 2400;

/**
 * The hero.
 *
 * The quote stays a real `<h1>`: selectable, crawlable, in the accessibility
 * tree, readable with JavaScript off. On pointer enter the engine samples the
 * live text and draws the decomposed field over the same box while the DOM
 * text goes transparent. The two are pixel-aligned because the particles were
 * sampled from the rendered glyphs, not from a guess at where they sit.
 */
export function Hero() {
  const { engine, introDone } = useGlyph();
  const releaseRef = useRef<number | null>(null);
  const [decomposed, setDecomposed] = useState(false);

  const open = useCallback(() => {
    const e = engine();
    if (!e || !introDone) return;
    e.enterHero();
    setDecomposed(true);
  }, [engine, introDone]);

  const close = useCallback(() => {
    engine()?.exitHero();
    setDecomposed(false);
  }, [engine]);

  const move = useCallback(
    (event: React.PointerEvent) => {
      if (!decomposed) return;
      engine()?.pointer(event.clientX, event.clientY);
    },
    [decomposed, engine]
  );

  const down = useCallback(
    (event: React.PointerEvent) => {
      const e = engine();
      if (!e || !introDone) return;

      if (event.pointerType === "touch") {
        // No hover on touch, so a tap does both jobs: it opens the field and
        // fires the ripple, then releases itself.
        if (!decomposed) {
          e.enterHero();
          setDecomposed(true);
        }
        e.pointer(event.clientX, event.clientY);
        e.ripple(event.clientX, event.clientY);

        if (releaseRef.current) window.clearTimeout(releaseRef.current);
        releaseRef.current = window.setTimeout(close, TOUCH_HOLD);
        return;
      }

      e.ripple(event.clientX, event.clientY);
    },
    [close, decomposed, engine, introDone]
  );

  useEffect(
    () => () => {
      if (releaseRef.current) window.clearTimeout(releaseRef.current);
    },
    []
  );

  return (
    <section className="hero reveal-region">
      <h1
        className="hero__quote"
        data-decomposed={decomposed}
        onPointerEnter={(e) => {
          if (e.pointerType !== "touch") open();
        }}
        onPointerMove={move}
        onPointerLeave={(e) => {
          if (e.pointerType !== "touch") close();
        }}
        onPointerDown={down}
      >
        {/*
          Two line sets, one per breakpoint. The hidden set has zero-size
          rects, and the sampler skips those, so the engine always measures
          exactly the lines on screen. This is why the quote can never wrap:
          a browser-inserted break would put the particles somewhere the real
          type is not, and the breaks are authored instead.
        */}
        <span className="hero__set hero__set--wide">
          <span className="hero__line hero__line--1" data-glyph-target data-glyph-hero>
            Everything will happen
          </span>
          <span className="hero__line hero__line--2" data-glyph-target data-glyph-hero>
            because I&rsquo;m going to
          </span>
          <span className="hero__line hero__line--3" data-glyph-target data-glyph-hero>
            make it happen.
          </span>
        </span>

        <span className="hero__set hero__set--narrow">
          <span className="hero__line" data-glyph-target data-glyph-hero>
            Everything
          </span>
          <span className="hero__line" data-glyph-target data-glyph-hero>
            will happen
          </span>
          <span className="hero__line" data-glyph-target data-glyph-hero>
            because I&rsquo;m
          </span>
          <span className="hero__line" data-glyph-target data-glyph-hero>
            going to
          </span>
          <span className="hero__line" data-glyph-target data-glyph-hero>
            make it
          </span>
          <span className="hero__line" data-glyph-target data-glyph-hero>
            happen.
          </span>
        </span>
      </h1>
    </section>
  );
}
