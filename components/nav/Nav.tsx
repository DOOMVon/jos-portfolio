"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DecodeBehaviour } from "@/lib/glyph/behaviours/decode";
import { GlyphSurface } from "@/lib/glyph/surface";
import { sampleElements } from "@/lib/glyph/targets/textMask";
import { createLoop } from "@/lib/glyph/ticker";
import { useScramble } from "@/lib/scramble";

/*
  At the landing scroll position it occupies exactly the box it always did; `.page` carries compensating
  top padding, so the hero sits where it always sat. The bar itself never moves and never stops accepting...
*/

const ITEMS = [
  { label: "HOME", href: "#top", target: "top" },
  { label: "MALVIN", href: "#malvin", target: "malvin" },
  { label: "WORKS", href: "#works", target: "works" },
  { label: "BLOGS", href: "#blogs", target: "blogs" },
  { label: "CONTACT", href: "#contacts", target: "contacts" },
] as const;

/*
  Hysteresis. Dispersing and reassembling use different thresholds so small
  scroll jitter around one value cannot flap the bar in and out.
*/
const HIDE_AFTER = 90;
const SHOW_BELOW = 24;
const HOVER_BAND = 120;
/** Touch has no hover, so scrolling back up this far asks for the bar instead. */
const PULL_UP = 48;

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
      aria-current={current ? "location" : undefined}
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
  const appliedRef = useRef("");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [active, setActive] = useState<string>("top");

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const sections = ITEMS.slice(1)
      .map((item) => document.getElementById(item.target))
      .filter((el): el is HTMLElement => el !== null);

    const locate = () => {
      let next = "top";
      for (const el of sections) {
        if (el.getBoundingClientRect().top <= window.innerHeight * 0.5) next = el.id;
      }
      setActive(next);
    };
    locate();
    window.addEventListener("scroll", locate, { passive: true });
    return () => window.removeEventListener("scroll", locate);
  }, []);

  const apply = useCallback(() => {
    const bar = barRef.current;
    const decode = decodeRef.current;
    if (!bar || !decode) return;
    // Runs every frame, so only touch the DOM when the value actually moved.
    // Snapped at the ends: the spring only approaches them, and 0.001 is a visible veil.
    const v = decode.value;
    const value = v > 0.995 ? "1" : v < 0.005 ? "0" : v.toFixed(3);
    if (value === appliedRef.current) return;
    appliedRef.current = value;
    bar.style.setProperty("--nav-decode", value);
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
    let focused = false;
    let pulled = false;
    let hidden = false;
    let turn = window.scrollY;
    const touch = window.matchMedia("(hover: none)").matches;

    const loop = createLoop(() => {
      apply();
      if (appliedRef.current === String(decode.target)) loop.sleep();
    });

    const evaluate = () => {
      const y = window.scrollY;
      if (!hidden && y > HIDE_AFTER) hidden = true;
      else if (hidden && y < SHOW_BELOW) hidden = false;

      if (touch) {
        if (y > turn) {
          turn = y;
          pulled = false;
        } else if (turn - y > PULL_UP) {
          pulled = true;
        }
        if (pulled) turn = Math.min(turn, y + PULL_UP + 1);
      }

      bar.dataset.over = String(y > HIDE_AFTER);

      const next = hovering || focused || pulled || !hidden ? 0 : 1;
      if (decode.target !== next) {
        decode.target = next;
        surface.run();
      }
      loop.wake();
    };

    const onScroll = () => evaluate();
    // A keyboard user must never land on a link they cannot see.
    const onFocusIn = (event: FocusEvent) => {
      focused = (event.target as Element).matches(":focus-visible");
      evaluate();
    };
    const onFocusOut = () => {
      focused = false;
      evaluate();
    };
    const onPointer = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const near = event.clientY < HOVER_BAND;
      if (near !== hovering) {
        hovering = near;
        evaluate();
      }
    };

    // rather than recomputed every frame.
    const observer = new ResizeObserver(() => decode.invalidate());
    observer.observe(bar);

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onPointer, { passive: true });
    bar.addEventListener("focusin", onFocusIn);
    bar.addEventListener("focusout", onFocusOut);
    evaluate();

    return () => {
      loop.sleep();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointermove", onPointer);
      bar.removeEventListener("focusin", onFocusIn);
      bar.removeEventListener("focusout", onFocusOut);
      observer.disconnect();
      surface.destroy();
      surfaceRef.current = null;
      decodeRef.current = null;
      bar.style.setProperty("--nav-decode", "0");
      appliedRef.current = "";
    };
  }, [apply, reducedMotion]);

  return (
    <nav className="nav reveal-region" aria-label="Primary" ref={barRef}>
      <canvas ref={canvasRef} className="nav__glyphs" aria-hidden="true" />
      {ITEMS.map((item) => (
        <NavItem key={item.label} {...item} current={item.target === active} />
      ))}
    </nav>
  );
}
