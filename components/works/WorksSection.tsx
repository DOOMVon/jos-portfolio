"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { TrailBehaviour, type TrailSource } from "@/lib/glyph/behaviours/trail";
import { GlyphSurface } from "@/lib/glyph/surface";
import { createLoop } from "@/lib/glyph/ticker";
import { ScrambleText } from "@/components/common/ScrambleText";
import { WORKS } from "@/lib/works/content";
import { WorkDetail } from "./WorkDetail";

const IDLE_MS = 2500;
/** Trackpads and touch emit a constant dribble of sub-pixel scroll events. */
const MOVE_EPS = 6;

const VISIBLE_DEPTH = 3.2;
const DETAIL_DEPTH = 2.1;
/** Outermost tiles dissolve over this much depth instead of switching off. */
const EDGE_FADE = 0.7;
/*
  How hard the stack counterweights itself. The diagonal is anchored on the selected tile,
  so at the first item every other tile trails one way and the composition is badly lopsided.
*/
/*
  Normalised against the list's own length. Tuned as a raw multiple of the
  index it scaled with the item count -- fine at six works, but at thirteen it
  shoved the selected tile 277px off centre.
*/
const BALANCE = 0.55;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function WorksSection() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tileRefs = useRef<Array<HTMLElement | null>>([]);
  const surfaceRef = useRef<GlyphSurface | null>(null);
  const trailRef = useRef<TrailBehaviour | null>(null);

  const [selected, setSelected] = useState(0);
  const [detail, setDetail] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const raw = useRef(0);
  const render = useRef(0);
  const velocity = useRef(0);
  const depth = useRef(VISIBLE_DEPTH);
  const painted = useRef("");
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

  const readScroll = useCallback(() => {
    const wrap = wrapRef.current;
    if (!wrap) return 0;
    const rect = wrap.getBoundingClientRect();
    const travel = rect.height - (stageRef.current?.clientHeight ?? window.innerHeight);
    if (travel <= 0) return 0;
    return clamp(-rect.top / travel, 0, 1) * last;
  }, [last]);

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
      const sign = v > 0 ? 1 : -1;

      return {
        x: r.width * 0.5,
        y: r.height * 0.5,
        dx: -sign,
        dy: 0,
        intensity,
        spread: Math.min(r.height * 0.42, 300),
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

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    let inView = false;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !inView) lastMove.current = performance.now();
        inView = entry.isIntersecting;
        if (inView) loop.wake();
        else loop.sleep();
      },
      { rootMargin: "20% 0px" }
    );

    const step = (now: number, dt: number) => {
      raw.current = readScroll();

      const idle = now - lastMove.current > IDLE_MS;
      if (idle && !detailRef.current) {
        detailRef.current = true;
        setDetail(true);
      }

      /*
        Snapping the page's scroll position instead would fight the user's input and re-trigger the idle timer,
        so only the rendering snaps -- scroll stays the source of truth and re-syncs the moment they move.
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

      const stage = stageRef.current;
      if (!stage) return;
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      const narrow = w < 768;
      const stepX = Math.min(w * (narrow ? 0.15 : 0.185), 210);
      const tierY = Math.min(h * (narrow ? 0.035 : 0.055), 58);

      // Horizontal counterweight only. The tiers are symmetric, so there is
      const mid = last / 2 || 1;
      const originX = ((index - mid) / mid) * BALANCE * stepX;
      const wantDepth = detailRef.current ? DETAIL_DEPTH : VISIBLE_DEPTH;
      depth.current += (wantDepth - depth.current) * k;
      const maxDepth = depth.current + EDGE_FADE;

      // At rest nothing changes, so nothing is written.
      const frame = `${index.toFixed(4)}|${maxDepth.toFixed(3)}|${w}|${h}`;
      if (frame === painted.current) {
        // Waiting for the detail timer still needs the clock; after that, nothing does.
        if (detailRef.current && Math.abs(target - index) < 0.001) loop.sleep();
        return;
      }
      painted.current = frame;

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

        const scale = 1 / (1 + ad * 0.2);
        const x = originX + d * stepX;
        const y = ad * tierY;

        node.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
        node.style.zIndex = String(200 - Math.round(ad * 20));
        /*
          Depth is brightness, not transparency. Overlapping tiles used to fade one by
          one, so each showed the tile behind through itself. Now the stack darkens as a
          group, and only its outer edge is ever see-through.
        */
        node.style.opacity = clamp((maxDepth - ad) / EDGE_FADE, 0, 1).toFixed(3);
        node.style.filter = `grayscale(${clamp(ad * 1.4, 0, 1).toFixed(3)}) brightness(${(
          1 - Math.min(0.62, ad * 0.24)
        ).toFixed(3)})`;
        node.dataset.selected = String(ad < 0.5);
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
  }, [last, readScroll, reducedMotion]);

  useEffect(() => {
    if (reducedMotion) return;
    const surface = surfaceRef.current;
    const trail = trailRef.current;
    const stage = stageRef.current;
    const tile = tileRefs.current[selectedRef.current];
    if (!surface || !trail || !stage || !tile) return;

    const s = stage.getBoundingClientRect();
    const t = tile.getBoundingClientRect();
    trail.burst(
      surface,
      t.left - s.left,
      t.top - s.top,
      t.width,
      t.height,
      performance.now()
    );
    surface.run();
  }, [detail, reducedMotion]);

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
          <ScrambleText
            as="h2"
            id="works-heading"
            className="works__title"
            text="Works"
          />
          <ScrambleText
            as="p"
            className="works__index"
            text={`${String(selected + 1).padStart(2, "0")} / ${String(
              WORKS.length
            ).padStart(2, "0")}`}
          />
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
                loading="lazy"
                decoding="async"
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
            {work.links.map((link) => (
              // Screen readers reach these by reading; the visible panel has the tab stops.
              <a key={link.href} href={link.href} tabIndex={-1}>
                {link.label ?? link.kind}
              </a>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}
