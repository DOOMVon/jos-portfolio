"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrambleText } from "@/components/common/ScrambleText";
import { TrailBehaviour } from "@/lib/glyph/behaviours/trail";
import { GlyphSurface } from "@/lib/glyph/surface";
import { subscribe } from "@/lib/glyph/ticker";
import { PAGES, SPREADS, type Page } from "@/lib/blogs/content";
import { BookPage, type StrokeStore } from "./BookPage";

/**
 * Blogs.
 *
 * Same scroll model as Works: a tall wrapper with a sticky stage, so page
 * scroll is the only input and the visitor is never trapped. Scroll progress
 * through the wrapper is mapped onto one continuous book position, which is
 * then read as three phases rather than kept as separate booleans:
 *
 *   0                OPEN_SPAN        1 - CLOSE_SPAN            1
 *   |-- cover opens --|--- reading ----|--- cover closes -------|
 *
 * Because reading position is a single continuous number, a fast scroll moves
 * through several leaves and a slow one crawls through part of a turn. The
 * "sustained scroll accelerates to the end" requirement needs no special
 * mechanism -- a linear map already gives it, and it stays reversible.
 */

/** Share of the section spent opening and closing the cover. */
const OPEN_SPAN = 0.1;
const CLOSE_SPAN = 0.1;

/**
 * Stillness before the book settles onto a page.
 *
 * Scroll maps continuously onto page position, so without this the book comes
 * to rest wherever the scroll happens to stop -- which is almost always
 * part-way through a turn. That left the page permanently "turning", and the
 * pencil, which needs a still surface, was disabled nearly all the time.
 *
 * Only the rendering settles. Scroll position stays the source of truth and
 * re-syncs the moment the reader moves again, so nothing fights their input.
 */
const SETTLE_MS = 170;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Ease so the cover starts and ends without a visible hinge snap. */
function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export function BlogsSection() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<HTMLDivElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  const leafRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [spread, setSpread] = useState(0);
  const [turning, setTurning] = useState(false);
  const [opened, setOpened] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const spreadRef = useRef(0);
  const turningRef = useRef(false);
  const openedRef = useRef(false);
  const readRef = useRef(0);
  const lastScroll = useRef(0);
  const lastY = useRef(0);
  const drawingRef = useRef(false);
  const velocity = useRef(0);

  /**
   * Every page's marks, keyed by page id and held in a ref.
   *
   * A ref rather than state because drawing must not re-render the book, and
   * keyed by page rather than kept as one canvas so turning a leaf cannot
   * disturb what is on the others.
   */
  const strokes = useRef<StrokeStore>(new Map()).current;

  /**
   * Turns between spreads. Six pages make three spreads and two turns:
   * (1,2) -> (3,4) -> (5,6). The cover close is a separate phase after them.
   */
  const turns = Math.max(1, SPREADS - 1);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  /**
   * Drawing locks page scroll.
   *
   * The book is scroll-driven, so without this a stray wheel tick while the
   * button is held would turn the leaf out from under the pencil. Holding to
   * draw is an explicit gesture; freezing progression for its duration is what
   * makes the page a stable surface.
   */
  const onDrawStart = useCallback(() => {
    drawingRef.current = true;
    document.body.style.overflow = "hidden";
  }, []);

  const onDrawEnd = useCallback(() => {
    drawingRef.current = false;
    document.body.style.overflow = "";
  }, []);

  useEffect(() => () => {
    document.body.style.overflow = "";
  }, []);

  // Timestamp of the last real scroll, used to decide when the book settles.
  useEffect(() => {
    lastY.current = window.scrollY;
    lastScroll.current = performance.now();
    const onScroll = () => {
      if (Math.abs(window.scrollY - lastY.current) < 2) return;
      lastY.current = window.scrollY;
      lastScroll.current = performance.now();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // ---- glyph trail -------------------------------------------------------
  const trailRef = useRef<TrailBehaviour | null>(null);
  const surfaceRef = useRef<GlyphSurface | null>(null);

  useEffect(() => {
    if (reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const fg =
      getComputedStyle(document.documentElement).getPropertyValue("--fg").trim() ||
      "#f5f5f0";

    const surface = new GlyphSurface(canvas, { capacity: 800, color: fg });
    const trail = new TrailBehaviour();

    // The same residue the Works stack leaves, emitted along the leading edge
    // of the turning leaf instead of behind a moving tile.
    trail.source = () => {
      const stage = stageRef.current;
      const book = bookRef.current;
      if (!stage || !book) return null;
      const intensity = clamp(Math.abs(velocity.current) * 3, 0, 1);
      if (intensity < 0.03) return null;

      const s = stage.getBoundingClientRect();
      const b = book.getBoundingClientRect();
      return {
        x: b.left - s.left + b.width / 2,
        y: b.top - s.top + b.height / 2,
        dx: velocity.current > 0 ? -1 : 1,
        dy: 0,
        intensity,
        spread: b.height * 0.6,
      };
    };

    surface.mount();
    surface.setBehaviour(trail);
    surfaceRef.current = surface;
    trailRef.current = trail;

    return () => {
      surface.destroy();
      surfaceRef.current = null;
      trailRef.current = null;
    };
  }, [reducedMotion]);

  // ---- the frame loop ----------------------------------------------------
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    let inView = false;
    const io = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting;
      },
      { rootMargin: "20% 0px" }
    );
    io.observe(wrap);

    const step = (now: number, dt: number) => {
      if (!inView) return;

      const rect = wrap.getBoundingClientRect();
      const travel = rect.height - window.innerHeight;
      const p = travel > 0 ? clamp(-rect.top / travel, 0, 1) : 0;

      // ---- phase 1: the cover -------------------------------------------
      const open = clamp(p / OPEN_SPAN, 0, 1);
      const close = clamp((p - (1 - CLOSE_SPAN)) / CLOSE_SPAN, 0, 1);
      const coverOpen = easeInOut(open) * (1 - easeInOut(close));

      const cover = coverRef.current;
      if (cover) {
        cover.style.transform = `rotateY(${-180 * coverOpen}deg)`;
        cover.style.pointerEvents = coverOpen > 0.5 ? "none" : "auto";
        /*
          The cover passes from in front of the pages to behind them. Closed,
          it sits over the right half; open, its inside face IS the left half
          and every turned leaf stacks on top of it. Flipping the layer at the
          halfway point is what makes that read correctly.
        */
        cover.style.zIndex = coverOpen > 0.5 ? "1" : "5";
      }

      const book = bookRef.current;
      if (book) {
        // A closed book is one page wide. Sliding the container right by half
        // a page keeps the cover centred in the stage while it is shut, and
        // returns the open spread to centre.
        book.style.transform = `translateX(${-25 * (1 - coverOpen)}%)`;
        book.dataset.open = String(coverOpen > 0.98);
        /*
          A shut book is one page wide, so its pages must not exist beside the
          cover. Driving this off the same coverOpen value the cover uses
          keeps the two in lockstep -- there is no combination of flags that
          can produce a closed cover with a page showing next to it.
        */
        /*
          Three cover states, all derived from one value so they cannot
          disagree:
            closed  - the book is one object; its pages do not exist yet
            lifting - the cover is still over the right half, so only the
                      right page is uncovered; the left half is not inside
                      the book yet
            open    - the cover has passed the spine and its inside face is
                      the surface the left page rests on
        */
        book.dataset.cover =
          coverOpen < 0.02 ? "closed" : coverOpen < 0.5 ? "lifting" : "open";
      }
      // Mirrored in a ref: the frame loop's closure never sees fresh state,
      // so comparing against `opened` directly fired setState every frame.
      const isOpen = coverOpen > 0.98;
      if (isOpen !== openedRef.current) {
        openedRef.current = isOpen;
        setOpened(isOpen);
      }

      // ---- phase 2: reading ---------------------------------------------
      const readSpan = 1 - OPEN_SPAN - CLOSE_SPAN;
      const raw = clamp((p - OPEN_SPAN) / readSpan, 0, 1) * turns;

      // Settle onto a whole page once scrolling stops.
      const settled = now - lastScroll.current > SETTLE_MS;
      const target = settled ? Math.round(raw) : raw;
      const prev = readRef.current;
      readRef.current += (target - prev) * (reducedMotion ? 1 : Math.min(1, dt * 9));
      const read = readRef.current;

      velocity.current = dt > 0 ? (read - prev) / dt / 8 : 0;

      const s = Math.min(turns, Math.floor(read + 0.0005));
      const t = clamp(read - s, 0, 1);

      if (s !== spreadRef.current) {
        spreadRef.current = s;
        setSpread(s);
      }

      // A wider dead zone than the animation needs: a page a fraction of a
      // degree from flat is a page you should be able to draw on.
      const isTurning = t > 0.01 && t < 0.99;
      if (isTurning !== turningRef.current) {
        turningRef.current = isTurning;
        setTurning(isTurning);
      }

      const leaf = leafRef.current;
      if (leaf) {
        // A flat graphic fold, not a simulated sheet of paper: modest angle,
        // no curl, no shadow. The perspective is set very long in CSS so the
        // turn reads as geometry rather than as a 3D effect.
        //
        // The leaf is always present: at rest it lies flat over the right
        // half and IS the right page, which is why turning never swaps
        // content underneath the reader mid-animation.
        leaf.style.transform = `rotateY(${-180 * easeInOut(t)}deg)`;
      }
    };

    const unsubscribe = subscribe(step);
    return () => {
      unsubscribe();
      io.disconnect();
    };
    // `opened` is read through the setter guard above; listing it would
    // resubscribe the loop on every cover state change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turns, reducedMotion]);

  /*
    Spread S shows pages 2S and 2S+1 side by side, so the book reads
    (1,2), (3,4), (5,6).

    The leaf that turns off spread S carries page 2S+1 on its front and page
    2S+2 on its back, and lifting it uncovers page 2S+3 on the right. At rest
    the leaf lies flat over the right half, which is why it IS the right page
    and turning never swaps content underneath the reader.

    Missing slots return a ruled blank rather than null: an empty slot showed
    the cover's bare inside face, which is the blank unruled page in the
    screenshots.
  */
  const slots = useMemo(() => {
    const at = (i: number): Page =>
      i >= 0 && i < PAGES.length ? PAGES[i] : { kind: "blank", id: `blank-${i}` };
    return {
      left: at(spread * 2),
      under: at(spread * 2 + 3),
      leafFront: at(spread * 2 + 1),
      leafBack: at(spread * 2 + 2),
    };
  }, [spread]);

  const drawable = opened && !turning;

  return (
    <section
      className="blogs"
      id="blogs"
      aria-labelledby="blogs-heading"
      ref={wrapRef}
      style={{ ["--blogs-spreads" as string]: SPREADS }}
    >
      <div className="blogs__stage" ref={stageRef}>
        <header className="blogs__head">
          <ScrambleText as="h2" id="blogs-heading" className="blogs__title" text="Blogs" />
          <ScrambleText
            as="p"
            className="blogs__index"
            text={`${String(Math.min(spread + 1, SPREADS)).padStart(2, "0")} / ${String(
              SPREADS
            ).padStart(2, "0")}`}
          />
        </header>

        <canvas ref={canvasRef} className="blogs__glyphs" aria-hidden="true" />

        <div className="book" ref={bookRef}>
          <div className="book__spread">
            <BookPage
              key={slots.left.id}
              page={slots.left}
              side="left"
              strokes={strokes}
              drawable={drawable}
              onDrawStart={onDrawStart}
              onDrawEnd={onDrawEnd}
            />

            <BookPage
              key={slots.under.id}
              page={slots.under}
              side="right"
              strokes={strokes}
              drawable={false}
              onDrawStart={onDrawStart}
              onDrawEnd={onDrawEnd}
            />

            {/* The turning leaf. Front is the page leaving, back is the one
                arriving on the left. */}
            <div className="leaf" ref={leafRef}>
              <div className="leaf__face leaf__face--front">
                <BookPage
                  key={slots.leafFront.id}
                  page={slots.leafFront}
                  side="right"
                  strokes={strokes}
                  drawable={drawable}
                  onDrawStart={onDrawStart}
                  onDrawEnd={onDrawEnd}
                />
              </div>
              <div className="leaf__face leaf__face--back">
                <BookPage
                  key={slots.leafBack.id}
                  page={slots.leafBack}
                  side="left"
                  strokes={strokes}
                  drawable={false}
                  onDrawStart={onDrawStart}
                  onDrawEnd={onDrawEnd}
                />
              </div>
            </div>
          </div>

          {/* The cover, hinged on the spine. */}
          <div className="book__cover" ref={coverRef}>
            <div className="cover__face cover__face--front">
              <span className="cover__mark" aria-hidden="true" />
              <span className="cover__title">BLOGS</span>
              <span className="cover__meta">NOTEBOOK</span>
            </div>
            <div className="cover__face cover__face--back" />
          </div>
        </div>

        <p className="blogs__hint" aria-hidden="true">
          HOLD LEFT TO DRAW &middot; HOLD RIGHT TO ERASE
        </p>
      </div>

      {/* Real content, independent of the book, for assistive tech and for
          anyone without JavaScript. */}
      <ul className="blogs__sr">
        {PAGES.filter((page) => page.kind === "post").map((page) =>
          page.kind === "post" ? (
            <li key={page.id}>
              <h3>{page.post.title}</h3>
              <p>
                {page.post.date} {page.post.category}
              </p>
              <p>{page.post.excerpt}</p>
              {page.post.content?.map((paragraph, i) => <p key={i}>{paragraph}</p>)}
            </li>
          ) : null
        )}
      </ul>
    </section>
  );
}
