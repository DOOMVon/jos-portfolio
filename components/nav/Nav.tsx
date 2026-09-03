"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DecodeBehaviour } from "@/lib/glyph/behaviours/decode";
import { GlyphSurface } from "@/lib/glyph/surface";
import { sampleElements } from "@/lib/glyph/targets/textMask";
import { useScramble } from "@/lib/scramble";

/**
 * Navigation.
 *
 * Fixed to the top of the viewport so it is reachable from every section.
 * At the landing scroll position it occupies exactly the box it always did;
 * `.page` carries compensating top padding, so the hero sits where it always
 * sat.
 *
 * Scrolling disperses the labels into glyphs and they fade out; bringing the
 * cursor near the top reassembles them. Both directions are one eased
 * parameter on a single behaviour, so there is no state in which the bar is
 * half-dissolved and half-rebuilt.
 *
 * The bar itself never moves and never stops accepting clicks. Only its
 * rendering changes, so the hit areas are wherever the user last saw them.
 */

const ITEMS = [
  { label: "HOME", href: "#top", target: "top", current: true },
  { label: "MALVIN", href: "#malvin", target: "malvin", current: false },
  { label: "WORKS", href: "#works", target: "works", current: false },
  { label: "BLOGS", href: "#blogs", target: "blogs", current: false },
  { label: "CONTACT", href: "#contacts", target: "contacts", current: false },
] as const;

/**
 * Hysteresis. Dispersing and reassembling use different thresholds so small
 * scroll jitter around one value cannot flap the bar in and out.
 */
const HIDE_AFTER = 90;
const SHOW_BELOW = 24;
/** How close to the top edge counts as reaching for the navigation. */
const HOVER_BAND = 120;

function NavItem({
  label,
  href,
  target,
  current,
}: {
  label: string;
  href: string;
  target: string | null;
  current: boolean;
}) {
  const { ref, start } = useScramble(label);

  return (
    <a
      href={href}
      className="nav__item"
      aria-current={current ? "page" : undefined}
      onPointerEnter={start}
      onFocus={start}
      onClick={(e) => {
        e.preventDefault();
        if (!target) return;
        if (target === "top") {
          window.scrollTo({ top: 0, behavior: "smooth" });
          return;
        }
        document
          .getElementById(target)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }}
    >
      <span ref={ref as React.RefObject<HTMLSpanElement>} data-glyph-target data-nav-label>
        {label}
      </span>
    </a>
  );
}

export function Nav() {
  const barRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const surfaceRef = useRef<GlyphSurface | null>(null);
  const decodeRef = useRef<DecodeBehaviour | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const apply = useCallback(() => {
    const bar = barRef.current;
    const decode = decodeRef.current;
    if (!bar || !decode) return;
    // The real labels fade as the field takes over, and vice versa.
    bar.style.setProperty("--nav-decode", String(decode.value));
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const bar = barRef.current;
    const canvas = canvasRef.current;
    if (!bar || !canvas) return;

    const fg =
      getComputedStyle(document.documentElement).getPropertyValue("--fg").trim() ||
      "#f5f5f0";

    const surface = new GlyphSurface(canvas, { capacity: 700, color: fg });
    const decode = new DecodeBehaviour();
    decode.sampler = sampleElements;
    decode.source = () =>
      Array.from(bar.querySelectorAll<HTMLElement>("[data-nav-label]"));
    decode.origin = () => {
      const r = canvas.getBoundingClientRect();
      return { x: r.left, y: r.top };
    };

    surface.mount();
    surface.setBehaviour(decode);
    surfaceRef.current = surface;
    decodeRef.current = decode;

    let hovering = false;
    let hidden = false;

    const evaluate = () => {
      const y = window.scrollY;
      if (!hidden && y > HIDE_AFTER) hidden = true;
      else if (hidden && y < SHOW_BELOW) hidden = false;

      const next = hovering || !hidden ? 0 : 1;
      if (decode.target !== next) {
        decode.target = next;
        surface.run();
      }
      apply();
    };

    const onScroll = () => evaluate();
    const onPointer = (event: PointerEvent) => {
      const near = event.clientY < HOVER_BAND;
      if (near !== hovering) {
        hovering = near;
        evaluate();
      }
    };

    // The label positions move with layout, so the sampled ink is discarded
    // rather than recomputed every frame.
    const observer = new ResizeObserver(() => decode.invalidate());
    observer.observe(bar);

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onPointer, { passive: true });
    evaluate();

    // Keep the DOM opacity in step for the whole eased transition.
    let raf = 0;
    const follow = () => {
      apply();
      raf = requestAnimationFrame(follow);
    };
    raf = requestAnimationFrame(follow);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointermove", onPointer);
      observer.disconnect();
      surface.destroy();
      surfaceRef.current = null;
      decodeRef.current = null;
      bar.style.setProperty("--nav-decode", "0");
    };
  }, [apply, reducedMotion]);

  return (
    <nav className="nav reveal-region" aria-label="Primary" ref={barRef}>
      <canvas ref={canvasRef} className="nav__glyphs" aria-hidden="true" />
      {ITEMS.map((item) => (
        <NavItem key={item.label} {...item} />
      ))}
    </nav>
  );
}
