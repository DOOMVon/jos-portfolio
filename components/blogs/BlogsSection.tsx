"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrambleText } from "@/components/common/ScrambleText";
import { Book, type Side } from "@/lib/book/book";
import { numbered, PAGES, POSTS } from "@/lib/blogs/content";
import { setCount } from "@/lib/header";
import { inSight, useMediaQuery, useReducedMotion } from "@/lib/media";
import type { Tool } from "@/lib/sketch/sketch";
import { BookPage } from "./BookPage";

const SWIPE = 10;
/** How far from the middle of the edge a corner begins, as a share of the page. */
const CORNER = 0.34;

export function BlogsSection() {
  const wrapRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<HTMLDivElement>(null);
  const lidRef = useRef<HTMLDivElement>(null);
  const leafRef = useRef<HTMLCanvasElement>(null);
  const spreadRef = useRef<HTMLDivElement>(null);
  const book = useRef<Book | null>(null);
  const swipe = useRef<{ x: number; y: number; held: boolean; at: number } | null>(
    null
  );

  const reducedMotion = useReducedMotion();
  const single = useMediaQuery("(max-width: 1023px)");
  const touch = useMediaQuery("(hover: none)");

  /** The step in front, and the one that lies still, if any. */
  const [step, setStep] = useState(0);
  const [open, setOpen] = useState(-1);
  /** Pages around this one are kept ready. Pages that only flash by are not. */
  const [base, setBase] = useState(0);
  const [seen, setSeen] = useState(false);
  const [tool, setTool] = useState<Tool | null>(null);

  const pages = useMemo(
    () => (single ? PAGES.filter(({ kind }) => kind !== "intro") : PAGES),
    [single]
  );
  const per = single ? 1 : 2;
  /** The post on a step. 0 is the contents. */
  const post = single ? Math.ceil(step / 2) : step;
  const stepOf = useCallback(
    (index: number) => (index < 0 ? 0 : single ? index * 2 + 1 : index + 1),
    [single]
  );

  useEffect(() => {
    const [wrap, stage, el, lid, leaf, spread] = [
      wrapRef.current,
      stageRef.current,
      bookRef.current,
      lidRef.current,
      leafRef.current,
      spreadRef.current,
    ];
    if (!wrap || !stage || !el || !lid || !leaf || !spread) return;
    const made = new Book({ wrap, stage, book: el, lid, leaf }, reducedMotion);
    book.current = made;
    made.onRest = (at) => {
      setOpen(at);
      if (at >= 0) setBase(at);
    };
    made.onStep = setStep;
    made.setPages(Array.from(spread.querySelectorAll<HTMLElement>(".bpage")), single);

    const io = new IntersectionObserver(
      (entries) => {
        const near = inSight(entries);
        made.see(near);
        if (near) setSeen(true);
      },
      { rootMargin: "20% 0px" }
    );
    io.observe(wrap);
    const wake = () => made.wake();
    const observer = new ResizeObserver(() => made.refresh());
    observer.observe(el);
    window.addEventListener("scroll", wake, { passive: true });
    return () => {
      io.disconnect();
      observer.disconnect();
      window.removeEventListener("scroll", wake);
      made.destroy();
      book.current = null;
    };
  }, [single, reducedMotion]);

  const count =
    post === 0
      ? `${numbered(POSTS.length - 1)} POSTS`
      : `${numbered(post - 1)} / ${numbered(POSTS.length - 1)}`;
  useEffect(() => setCount("blogs", count), [count]);

  const go = useCallback(
    (index: number) => {
      setBase(stepOf(index));
      book.current?.go(stepOf(index));
    },
    [stepOf]
  );

  const grip = (side: Side) => ({
    "data-side": side,
    onPointerMove: (event: React.PointerEvent) => {
      if (event.pointerType === "touch") return;
      const { top, height } = event.currentTarget.getBoundingClientRect();
      const from = Math.abs((event.clientY - top) / height - 0.5);
      book.current?.peek(from > CORNER ? side : null, event.clientY);
    },
    onPointerLeave: () => book.current?.peek(null),
    onPointerDown: (event: React.PointerEvent) => {
      if (event.pointerType === "touch" || event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      book.current?.grab(side, event.clientX, event.clientY);
      swipe.current = { x: 0, y: 0, held: true, at: event.timeStamp };
    },
  });

  const onMove = (event: React.PointerEvent) => {
    const from = swipe.current;
    if (!from) return;
    const { clientX: x, clientY: y, timeStamp } = event;
    if (!from.held) {
      const dx = x - from.x;
      if (Math.abs(dx) < SWIPE) return;
      if (Math.abs(dx) < Math.abs(y - from.y) * 1.3) {
        swipe.current = null;
        return;
      }
      const side = dx < 0 ? "right" : "left";
      from.held = book.current?.grab(side, x, y, 1.9) ?? false;
      if (!from.held) swipe.current = null;
    }
    book.current?.drag(x, y, (timeStamp - from.at) / 1000);
    from.at = timeStamp;
  };

  const onDrop = (event: React.PointerEvent) => {
    const from = swipe.current;
    if (from?.held) book.current?.drop((event.timeStamp - from.at) / 1000);
    swipe.current = null;
  };

  return (
    <section
      className="blogs"
      id="blogs"
      aria-labelledby="blogs-heading"
      ref={wrapRef}
      style={{ ["--posts" as string]: POSTS.length }}
    >
      {POSTS.map(({ id }, i) => (
        <span
          key={id}
          id={`notebook-${id}`}
          className="blogs__place"
          style={{ ["--n" as string]: i }}
        />
      ))}
      <div
        className="blogs__stage"
        ref={stageRef}
        onKeyDown={(event) => {
          const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
          if (by) book.current?.go(step + by);
        }}
      >
        <header className="blogs__head">
          <ScrambleText
            as="h2"
            id="blogs-heading"
            className="blogs__title"
            text="Blogs"
          />
          <p className="blogs__index">{count}</p>
        </header>

        <div
          className="book"
          ref={bookRef}
          data-cover="closed"
          data-open="false"
          onPointerDown={(event) => {
            if (event.pointerType !== "touch" || open < 0) return;
            const { clientX: x, clientY: y, timeStamp: at } = event;
            swipe.current = { x, y, held: false, at };
          }}
          onPointerMove={onMove}
          onPointerUp={onDrop}
          onPointerCancel={onDrop}
          onLostPointerCapture={onDrop}
        >
          <div className="book__spread" ref={spreadRef}>
            {pages.map((page, i) => {
              const at = Math.floor(i / per);
              return (
                <BookPage
                  key={page.id}
                  page={page}
                  side={!single && i % 2 === 0 ? "left" : "right"}
                  near={seen && Math.abs(at - base) <= 1}
                  live={at === open}
                  auto={!reducedMotion}
                  tool={tool}
                  touch={touch}
                  onTool={setTool}
                  onOpen={go}
                />
              );
            })}
          </div>
          <canvas className="book__leaf" ref={leafRef} aria-hidden="true" />
          <div className="book__grip" aria-hidden="true" {...grip("left")} />
          <div className="book__grip" aria-hidden="true" {...grip("right")} />

          <div className="book__cover" ref={lidRef}>
            <button
              type="button"
              className="cover__face cover__face--front"
              onClick={() => go(-1)}
              aria-label="Open the notebook"
            >
              <span className="cover__mark" aria-hidden="true" />
              <span className="cover__title">BLOGS</span>
              <span className="cover__meta">NOTEBOOK</span>
            </button>
            <div className="cover__face cover__face--back" />
          </div>
        </div>

        <div className="blogs__jump" role="group" aria-label="Pages of the notebook">
          <button
            type="button"
            className="blogs__to"
            aria-current={post === 0}
            onClick={() => go(-1)}
          >
            CONTENTS
          </button>
          {POSTS.map(({ id, title }, i) => (
            <button
              key={id}
              type="button"
              className="blogs__to"
              aria-current={post === i + 1}
              aria-label={`${numbered(i)}, ${title}`}
              onClick={() => go(i)}
            >
              {numbered(i)}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
