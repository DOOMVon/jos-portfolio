"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrambleText } from "@/components/common/ScrambleText";
import { createLoop } from "@/lib/glyph/ticker";
import { PAGES, SPREADS, type Page } from "@/lib/blogs/content";
import { setCount } from "@/lib/header";
import { inSight, useMediaQuery, useReducedMotion } from "@/lib/media";
import { BookPage, type StrokeStore } from "./BookPage";

const OPEN_SPAN = 0.1;
const CLOSE_SPAN = 0.1;

const SETTLE_MS = 170;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export function BlogsSection() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<HTMLDivElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  const leafRef = useRef<HTMLDivElement>(null);

  const [spread, setSpread] = useState(0);
  const [turning, setTurning] = useState(false);
  const [opened, setOpened] = useState(false);
  const reducedMotion = useReducedMotion();
  const single = useMediaQuery("(max-width: 1023px)");

  const spreadRef = useRef(0);
  const turningRef = useRef(false);
  const openedRef = useRef(false);
  const readRef = useRef(0);
  const lastScroll = useRef(0);
  const lastY = useRef(0);
  const drawingRef = useRef(false);

  const strokes = useRef<StrokeStore>(new Map()).current;

  const leaves = useMemo(
    () => (single ? PAGES.filter((page) => page.kind !== "blank") : PAGES),
    [single]
  );
  const steps = single ? leaves.length : SPREADS;
  const turns = Math.max(1, steps - 1);

  const onDrawStart = useCallback(() => {
    drawingRef.current = true;
  }, []);

  const onDrawEnd = useCallback(() => {
    drawingRef.current = false;
  }, []);

  // Blocks the wheel rather than hiding overflow, which drops the scrollbar and shifts the book.
  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      if (event.buttons === 0) drawingRef.current = false;
      if (drawingRef.current) event.preventDefault();
    };
    const release = () => {
      drawingRef.current = false;
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", release);
    };
  }, []);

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

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    let inView = false;
    const io = new IntersectionObserver(
      (entries) => {
        inView = inSight(entries);
        if (inView) loop.wake();
        else loop.sleep();
      },
      { rootMargin: "20% 0px" }
    );
    let painted = "";

    const step = (now: number, dt: number) => {
      const rect = wrap.getBoundingClientRect();
      const travel = rect.height - (stageRef.current?.clientHeight ?? window.innerHeight);
      const p = travel > 0 ? clamp(-rect.top / travel, 0, 1) : 0;

      const open = clamp(p / OPEN_SPAN, 0, 1);
      const close = clamp((p - (1 - CLOSE_SPAN)) / CLOSE_SPAN, 0, 1);
      const coverOpen = easeInOut(open) * (1 - easeInOut(close));

      const readSpan = 1 - OPEN_SPAN - CLOSE_SPAN;
      const raw = clamp((p - OPEN_SPAN) / readSpan, 0, 1) * turns;

      const settled = now - lastScroll.current > SETTLE_MS;
      const target = settled ? Math.round(raw) : raw;
      readRef.current += (target - readRef.current) * (reducedMotion ? 1 : Math.min(1, dt * 9));
      if (Math.abs(target - readRef.current) < 0.0005) readRef.current = target;
      const read = readRef.current;

      const frame = `${coverOpen.toFixed(4)}|${read.toFixed(4)}`;
      if (frame === painted) {
        if (settled && read === target) loop.sleep();
        return;
      }
      painted = frame;

      const cover = coverRef.current;
      if (cover) {
        cover.style.transform = `rotateY(${-180 * coverOpen}deg)`;
        cover.style.pointerEvents = coverOpen > 0.5 ? "none" : "auto";
        cover.style.zIndex = coverOpen > 0.5 ? "1" : "5";
        cover.style.opacity = single ? String(clamp((0.92 - coverOpen) / 0.4, 0, 1)) : "";
      }

      const book = bookRef.current;
      if (book) {
        book.style.transform = single ? "" : `translateX(${-25 * (1 - coverOpen)}%)`;
        book.dataset.open = String(coverOpen > 0.98);
        book.dataset.cover =
          coverOpen < 0.02 ? "closed" : coverOpen < 0.5 ? "lifting" : "open";
      }
      // A ref, because this loop never sees new state.
      const isOpen = coverOpen > 0.98;
      if (isOpen !== openedRef.current) {
        openedRef.current = isOpen;
        setOpened(isOpen);
      }

      const s = Math.min(turns, Math.floor(read + 0.0005));
      const t = clamp(read - s, 0, 1);

      if (s !== spreadRef.current) {
        spreadRef.current = s;
        setSpread(s);
      }

      const isTurning = t > 0.01 && t < 0.99;
      if (isTurning !== turningRef.current) {
        turningRef.current = isTurning;
        setTurning(isTurning);
      }

      const leaf = leafRef.current;
      if (leaf) {
        leaf.style.transform = `rotateY(${-180 * easeInOut(t)}deg)`;
        leaf.style.opacity = single ? String(clamp((0.92 - easeInOut(t)) / 0.4, 0, 1)) : "";
      }
    };

    const loop = createLoop(step);
    const wake = () => {
      if (inView) loop.wake();
    };
    io.observe(wrap);
    window.addEventListener("scroll", wake, { passive: true });
    window.addEventListener("resize", wake);
    return () => {
      window.removeEventListener("scroll", wake);
      window.removeEventListener("resize", wake);
      loop.sleep();
      io.disconnect();
    };
  }, [turns, reducedMotion, single]);

  const slots = useMemo(() => {
    const at = (i: number): Page =>
      i >= 0 && i < leaves.length ? leaves[i] : { kind: "blank", id: `blank-${i}` };
    if (single) {
      return {
        left: at(-1),
        under: at(spread + 1),
        leafFront: at(spread),
        leafBack: at(-2),
      };
    }
    return {
      left: at(spread * 2),
      under: at(spread * 2 + 3),
      leafFront: at(spread * 2 + 1),
      leafBack: at(spread * 2 + 2),
    };
  }, [spread, single, leaves]);

  const drawable = opened && !turning;
  const count = `${String(Math.min(spread + 1, steps)).padStart(2, "0")} / ${String(
    steps
  ).padStart(2, "0")}`;
  useEffect(() => setCount("blogs", count), [count]);

  return (
    <section
      className="blogs"
      id="blogs"
      aria-labelledby="blogs-heading"
      ref={wrapRef}
      style={{ ["--blogs-spreads" as string]: steps }}
    >
      <div className="blogs__stage" ref={stageRef}>
        <header className="blogs__head">
          <ScrambleText as="h2" id="blogs-heading" className="blogs__title" text="Blogs" />
          <ScrambleText
            as="p"
            className="blogs__index"
            text={count}
          />
        </header>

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

      {BLOGS_AS_TEXT}
    </section>
  );
}

const BLOGS_AS_TEXT = (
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
);
