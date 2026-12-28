"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DecodeBehaviour } from "@/lib/glyph/behaviours/decode";
import { GlyphSurface } from "@/lib/glyph/surface";
import { sampleElements } from "@/lib/glyph/targets/textMask";
import { createLoop } from "@/lib/glyph/ticker";
import { useReducedMotion } from "@/lib/media";
import { useScramble } from "@/lib/scramble";
import { paper } from "@/lib/theme";

const ITEMS = [
  { label: "HOME", href: "#top", target: "top" },
  { label: "MALVIN", href: "#malvin", target: "malvin" },
  { label: "WORKS", href: "#works", target: "works" },
  { label: "BLOGS", href: "#blogs", target: "blogs" },
  { label: "CONTACT", href: "#contacts", target: "contacts" },
] as const;

const HIDE_AFTER = 90;
const SHOW_BELOW = 24;
const HOVER_BAND = 120;
const PULL_UP = 48;

function NavItem({
  label,
  href,
  target,
  current,
  onGo,
}: {
  label: string;
  href: string;
  target: string;
  current: boolean;
  onGo: (target: string) => void;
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
        onGo(target);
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
  const reducedMotion = useReducedMotion();
  const [active, setActive] = useState<string>("top");

  const located = useRef("top");
  const heading = useRef<string | null>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          located.current = target.id;
          if (heading.current && heading.current !== target.id) continue;
          heading.current = null;
          setActive(target.id);
        }
      },
      { rootMargin: "-50% 0px -50% 0px" }
    );
    for (const { target } of ITEMS) {
      const section = document.getElementById(target);
      if (section) observer.observe(section);
    }

    const settle = () => {
      if (!heading.current) return;
      heading.current = null;
      setActive(located.current);
    };
    const interrupts = ["scrollend", "wheel", "touchstart", "keydown"] as const;
    for (const type of interrupts) {
      window.addEventListener(type, settle, { passive: true });
    }
    return () => {
      observer.disconnect();
      for (const type of interrupts) window.removeEventListener(type, settle);
    };
  }, []);

  /** Marks the link right away. `settle` corrects it if the scroll is interrupted. */
  const go = useCallback((target: string) => {
    if (target !== located.current) heading.current = target;
    setActive(target);
  }, []);

  const apply = useCallback(() => {
    const bar = barRef.current;
    const decode = decodeRef.current;
    if (!bar || !decode) return;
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

    const surface = new GlyphSurface(canvas, { capacity: 700, color: paper() });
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
        <NavItem
          key={item.label}
          {...item}
          current={item.target === active}
          onGo={go}
        />
      ))}
    </nav>
  );
}
