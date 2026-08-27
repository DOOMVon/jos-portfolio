"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { TrailBehaviour, type TrailSource } from "@/lib/glyph/behaviours/trail";
import { GlyphSurface } from "@/lib/glyph/surface";
import { subscribe } from "@/lib/glyph/ticker";
import { WORKS } from "@/lib/works/content";
import { WorkDetail } from "./WorkDetail";

/**
 * Works.
 *
 * A tall wrapper with a sticky stage inside it. Scroll position through the
 * wrapper is the carousel's only input, which means the page never hijacks
 * the wheel: the user scrolls normally, arrives at Works, moves through the
 * stack, and continues past it. There is no scroll trap and no snapping
 * fight, and the section has real height so the boundaries in both
 * directions are ordinary page scroll.
 *
 * Per-frame work writes transforms straight to the tile nodes. React state
 * holds only what changes rarely -- which item is selected, and whether the
 * detail composition is open -- so scrolling never re-renders the tree.
 */

/** Milliseconds of stillness before the detail composition opens. */
const IDLE_MS = 3000;
/**
 * Scroll delta required to count as real movement.
 *
 * Trackpads and touch emit a constant dribble of sub-pixel scroll events.
 * Without a floor, the detail state would be dismissed by noise the moment
 * it appeared and would be effectively unreachable on those devices.
 */
const MOVE_EPS = 6;

/** Tiles beyond this depth are not worth drawing. */
const VISIBLE_DEPTH = 3.2;
/**
 * Shallower while the detail panel is open, so the tail of the stack cannot
 * reach across and sit underneath the project text.
 */
const DETAIL_DEPTH = 2.1;
/**
 * How hard the stack counterweights itself.
 *
 * The diagonal is anchored on the selected tile, so at the first item every
 * other tile trails one way and the composition is badly lopsided. Sliding
 * the whole stack against its own mass keeps the negative space even at both
 * ends of the run while leaving the selected tile on the focal point.
 */
const BALANCE = 0.22;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function WorksSection() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tileRefs = useRef<Array<HTMLElement | null>>([]);

  const [selected, setSelected] = useState(0);
  const [detail, setDetail] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  // Animation state lives in refs: touching React per frame would re-render
  // the whole stack sixty times a second for no benefit.
  const raw = useRef(0);
  const render = useRef(0);
  const velocity = useRef(0);
  const lastMove = useRef(0);
  const lastScrollY = useRef(0);
  const detailRef = useRef(false);
  const selectedRef = useRef(0);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const last = WORKS.length - 1;

  /** Scroll progress through the wrapper, as a continuous tile index. */
  const readScroll = useCallback(() => {
    const wrap = wrapRef.current;
    if (!wrap) return 0;
    const rect = wrap.getBoundingClientRect();
    const travel = rect.height - window.innerHeight;
    if (travel <= 0) return 0;
    return clamp(-rect.top / travel, 0, 1) * last;
  }, [last]);

  // ---- the trail surface -------------------------------------------------
  useEffect(() => {
    if (reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const fg =
      getComputedStyle(document.documentElement).getPropertyValue("--fg").trim() ||
      "#f5f5f0";

    const surface = new GlyphSurface(canvas, { capacity: 900, color: fg });
    const trail = new TrailBehaviour();

    trail.source = (): TrailSource | null => {
      const stage = stageRef.current;
      if (!stage) return null;
      const v = velocity.current;
      const intensity = clamp(Math.abs(v) * 2.4, 0, 1);
      if (intensity < 0.02) return null;

      const r = stage.getBoundingClientRect();
      // Along the stack's diagonal, signed by travel direction.
      const sign = v > 0 ? 1 : -1;
      const dx = -0.82 * sign;
      const dy = -0.57 * sign;

      return {
        x: r.width * 0.42,
        y: r.height * 0.5,
        dx,
        dy,
        intensity,
        spread: Math.min(r.width, r.height) * 0.42,
      };
    };

    surface.mount();
    surface.setBehaviour(trail);

    return () => surface.destroy();
  }, [reducedMotion]);

  // ---- scroll listening --------------------------------------------------
  useEffect(() => {
    lastScrollY.current = window.scrollY;
    lastMove.current = performance.now();

    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - lastScrollY.current) < MOVE_EPS) return;
      lastScrollY.current = y;
      lastMove.current = performance.now();
      if (detailRef.current) {
        detailRef.current = false;
        setDetail(false);
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // ---- the frame loop ----------------------------------------------------
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    let inView = false;
    const io = new IntersectionObserver(
      ([entry]) => {
        // Restart the idle clock on entry. Otherwise a visitor who spends
        // more than three seconds anywhere above Works arrives to find the
        // detail composition already open, having never seen the carousel.
        if (entry.isIntersecting && !inView) lastMove.current = performance.now();
        inView = entry.isIntersecting;
      },
      { rootMargin: "20% 0px" }
    );
    io.observe(wrap);

    const step = (now: number, dt: number) => {
      if (!inView) return;

      raw.current = readScroll();

      const idle = now - lastMove.current > IDLE_MS;
      if (idle && !detailRef.current) {
        detailRef.current = true;
        setDetail(true);
      }

      /*
        While the detail composition is open the rendered index eases to a
        whole number so the selected tile sits exactly on the focal point.
        Snapping the page's scroll position instead would fight the user's
        input and re-trigger the idle timer, so only the rendering snaps --
        scroll stays the source of truth and re-syncs the moment they move.
      */
      const target = detailRef.current ? Math.round(raw.current) : raw.current;
      const prev = render.current;
      const k = reducedMotion ? 1 : Math.min(1, dt * 7);
      render.current += (target - render.current) * k;
      velocity.current = dt > 0 ? (render.current - prev) / dt / 60 : 0;

      const index = render.current;
      const nearest = clamp(Math.round(index), 0, last);
      if (nearest !== selectedRef.current) {
        selectedRef.current = nearest;
        setSelected(nearest);
      }

      // ---- lay out the stack ---------------------------------------------
      const stage = stageRef.current;
      if (!stage) return;
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      /*
        Narrow viewports get a tighter diagonal. At full step the tail of the
        stack climbs into the section header and drops past the detail panel,
        because the vertical budget is a fraction of the desktop one.
      */
      const narrow = w < 768;
      const stepX = Math.min(w * (narrow ? 0.13 : 0.16), 190);
      const stepY = Math.min(h * (narrow ? 0.06 : 0.12), 120);

      const balance = (index - last / 2) * BALANCE;
      const originX = balance * stepX;
      const originY = balance * stepY;
      const maxDepth = detailRef.current ? DETAIL_DEPTH : VISIBLE_DEPTH;

      for (let i = 0; i < WORKS.length; i++) {
        const node = tileRefs.current[i];
        if (!node) continue;

        const d = i - index;
        const ad = Math.abs(d);

        if (ad > maxDepth) {
          node.style.opacity = "0";
          node.style.visibility = "hidden";
          continue;
        }
        node.style.visibility = "visible";

        // Depth falls off gently: a hard perspective would read as a 3D
        // gimmick rather than a stack of physical work.
        const scale = 1 / (1 + ad * 0.17);
        const x = originX + d * stepX;
        const y = originY + d * stepY;

        node.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
        node.style.zIndex = String(200 - Math.round(ad * 20));
        node.style.opacity = String(1 - Math.min(0.62, ad * 0.24));
        // Grayscale is the hierarchy mechanism: the selected tile is the only
        // one at full clarity, but the others stay legible.
        node.style.filter = `grayscale(${clamp(ad * 1.4, 0, 1)}) contrast(${
          1 - clamp(ad * 0.1, 0, 0.28)
        })`;
        node.dataset.selected = String(ad < 0.5);
      }
    };

    const unsubscribe = subscribe(step);
    return () => {
      unsubscribe();
      io.disconnect();
    };
    // `detail` is deliberately not a dependency: it is mirrored in
    // detailRef, and listing it would tear down and re-subscribe the frame
    // loop every time the composition opens or closes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last, readScroll, reducedMotion]);

  const item = WORKS[selected];

  return (
    <section
      className="works"
      id="works"
      aria-labelledby="works-heading"
      ref={wrapRef}
      style={{ ["--works-count" as string]: WORKS.length }}
    >
      <div className="works__stage" ref={stageRef} data-detail={detail}>
        <header className="works__head">
          <h2 className="works__title" id="works-heading">
            Works
          </h2>
          <p className="works__index">
            {String(selected + 1).padStart(2, "0")} / {String(WORKS.length).padStart(2, "0")}
          </p>
        </header>

        <canvas ref={canvasRef} className="works__canvas" aria-hidden="true" />

        <div className="works__stack" ref={stackRef}>
          {WORKS.map((work, i) => (
            <figure
              key={work.id}
              className="tile"
              ref={(node) => {
                tileRefs.current[i] = node;
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="tile__image"
                src={work.image}
                alt={work.imageAlt}
                width={1200}
                height={900}
                draggable={false}
              />
              <figcaption className="tile__caption">
                <span>{String(i + 1).padStart(2, "0")}</span>
                <span>{work.category}</span>
              </figcaption>
            </figure>
          ))}
        </div>

        <WorkDetail item={item} open={detail} reducedMotion={reducedMotion} />
      </div>

      {/*
        Every item as plain text. The carousel is a presentation of this list,
        not the only copy of it, so the content survives with JavaScript off
        and reads cleanly to assistive technology.
      */}
      <ul className="works__sr">
        {WORKS.map((work) => (
          <li key={work.id}>
            <h3>{work.title}</h3>
            <p>{work.description}</p>
            <p>
              {work.category} &middot; {work.duration} &middot; {work.role} &middot;{" "}
              {work.team}
            </p>
            {work.link ? <a href={work.link.href}>{work.link.kind}</a> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
