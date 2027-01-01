"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useGlyph } from "@/components/glyph/GlyphContext";
import { DecodeBehaviour } from "@/lib/glyph/behaviours/decode";
import { printedLetters, spots } from "@/lib/glyph/spots";
import { GlyphSurface } from "@/lib/glyph/surface";
import { sampleElements, type MaskSample } from "@/lib/glyph/targets/textMask";
import { createLoop } from "@/lib/glyph/ticker";
import { useCount } from "@/lib/header";
import { useReducedMotion } from "@/lib/media";
import { useScramble } from "@/lib/scramble";
import { Daylight } from "./Daylight";
import { NavString, type NavStringHandle } from "./NavString";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

const ITEMS = [
  { label: "HOME", title: "Home", href: "#top", target: "top" },
  { label: "MALVIN", title: "About", href: "#malvin", target: "malvin" },
  { label: "WORKS", title: "Works", href: "#works", target: "works" },
  { label: "BLOGS", title: "Blogs", href: "#blogs", target: "blogs" },
  { label: "CONTACT", title: "Contact", href: "#contacts", target: "contacts" },
] as const;

const OPEN_ABOVE = 96;
const FOLD_BELOW = 136;
const BACKDROP_AFTER = 40;
const CLOSE_AFTER = 24;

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
      <span
        ref={ref as React.RefObject<HTMLSpanElement>}
        data-glyph-target
        data-nav-label
      >
        {label}
      </span>
    </a>
  );
}

interface Fold {
  surface: GlyphSurface;
  decode: DecodeBehaviour;
  /** Text shapes by section. They only change with the size of the window. */
  samples: Map<string, MaskSample>;
}

export function Nav() {
  const barRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stringRef = useRef<NavStringHandle>(null);
  const foldRef = useRef<Fold | null>(null);
  const tapRef = useRef<(open: boolean) => void>(() => {});
  const { header, finale } = useGlyph();
  const reducedMotion = useReducedMotion();
  const [active, setActive] = useState<string>("top");
  const [wanted, setWanted] = useState(false);

  const located = useRef("top");
  const heading = useRef<string | null>(null);

  useEffect(() => {
    const places = new Map<Element, string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          const id = places.get(target);
          if (!isIntersecting || !id) continue;
          located.current = id;
          if (heading.current && heading.current !== id) continue;
          heading.current = null;
          setActive(id);
        }
      },
      { rootMargin: "-50% 0px -50% 0px" }
    );
    for (const { target } of ITEMS) {
      const place = document.getElementById(target);
      if (!place) continue;
      // A link may lead to a spot inside its section.
      const section = place.closest("section") ?? place;
      places.set(section, target);
      observer.observe(section);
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
  const go = useCallback(
    (target: string) => {
      if (target !== located.current) heading.current = target;
      if (target === "contacts") finale.current?.skip();
      setActive(target);
      tapRef.current(false);
    },
    [finale]
  );

  const folded = active !== "top" && !wanted;
  const foldedRef = useRef(folded);
  const shape = folded ? active : "open";
  const shapeRef = useRef(shape);

  useEffect(() => {
    document.documentElement.dataset.header = "live";
    return () => {
      delete document.documentElement.dataset.header;
    };
  }, []);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    let hovering = false;
    let focused = false;
    let tapped = false;
    let tappedAt = 0;

    const evaluate = () => setWanted(hovering || focused || tapped);
    tapRef.current = (open) => {
      tapped = open;
      tappedAt = window.scrollY;
      evaluate();
    };

    const onScroll = () => {
      const y = window.scrollY;
      bar.dataset.over = String(y > BACKDROP_AFTER);
      if (tapped && Math.abs(y - tappedAt) > CLOSE_AFTER) tapRef.current(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      // The ribbon would jump away with the line it hangs from.
      if ((event.target as Element).closest?.(".ribbon")) return;
      const near = event.clientY < (hovering ? FOLD_BELOW : OPEN_ABOVE);
      if (near === hovering) return;
      hovering = near;
      evaluate();
    };
    const onLeave = () => {
      hovering = false;
      evaluate();
    };
    const onDown = (event: PointerEvent) => {
      if (tapped && !bar.contains(event.target as Node)) tapRef.current(false);
    };
    const onFocusIn = (event: FocusEvent) => {
      focused = (event.target as Element).matches(":focus-visible");
      evaluate();
    };
    const onFocusOut = () => {
      focused = false;
      evaluate();
    };

    const page = document.documentElement;
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("pointerdown", onDown);
    page.addEventListener("pointerleave", onLeave);
    bar.addEventListener("focusin", onFocusIn);
    bar.addEventListener("focusout", onFocusOut);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerdown", onDown);
      page.removeEventListener("pointerleave", onLeave);
      bar.removeEventListener("focusin", onFocusIn);
      bar.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (reducedMotion || !canvas) return;
    const surface = new GlyphSurface(canvas, { capacity: 700 });
    const decode = new DecodeBehaviour();
    const samples = new Map<string, MaskSample>();
    surface.mount();
    surface.setBehaviour(decode);
    foldRef.current = { surface, decode, samples };
    const observer = new ResizeObserver(() => samples.clear());
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      surface.destroy();
      foldRef.current = null;
    };
  }, [reducedMotion]);

  useIsomorphicLayoutEffect(() => {
    const bar = barRef.current;
    const before = shapeRef.current;
    if (!bar || before === shape) return;
    shapeRef.current = shape;
    foldedRef.current = folded;

    const links = parseFloat(bar.style.getPropertyValue("--links") || "1");
    // A new title starts empty, whatever the last one was showing.
    const title =
      folded && before !== "open"
        ? 0
        : parseFloat(bar.style.getPropertyValue("--title") || "0");
    const show = (t: number) => {
      const leave = Math.max(0, 1 - t / 0.2);
      const arrive = Math.max(0, (t - 0.74) / 0.26);
      const blend = (from: number, coming: boolean) =>
        String(coming ? from + (1 - from) * arrive : from * leave);
      bar.style.setProperty("--links", blend(links, !folded));
      bar.style.setProperty("--title", blend(title, folded));
    };

    const fold = foldRef.current;
    if (!fold) {
      show(1);
      return;
    }
    const { surface, decode, samples } = fold;
    const sample = (key: string) => {
      let found = samples.get(key);
      if (!found) {
        const parts = key === "open" ? "[data-nav-label]" : "[data-nav-title]";
        const box = surface.canvas.getBoundingClientRect();
        found = sampleElements(
          Array.from(bar.querySelectorAll<HTMLElement>(parts)),
          600
        );
        for (let i = 0; i < found.count; i++) {
          found.x[i] -= box.left;
          found.y[i] -= box.top;
        }
        samples.set(key, found);
      }
      return found;
    };
    const from = before === "open" && !decode.isActive() ? sample("open") : null;
    decode.morph(surface, sample(shape), from);
    surface.run();
    show(0);
    stringRef.current?.strike(0, folded ? 420 : -300);

    const loop = createLoop(() => {
      show(decode.progress);
      if (!decode.isActive()) loop.sleep();
    });
    loop.wake();
    return () => loop.sleep();
  }, [shape, folded]);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const labels = Array.from(bar.querySelectorAll<HTMLElement>("[data-nav-label]"));
    header.current = {
      line: () => (foldedRef.current ? null : (stringRef.current?.y() ?? null)),
      letters: () => {
        const words = foldedRef.current
          ? Array.from(bar.querySelectorAll<HTMLElement>("[data-nav-title]")).map(
              (node) => ({ node, text: node.textContent ?? "" })
            )
          : labels.map((node, i) => ({ node, text: ITEMS[i].label as string }));
        return words.flatMap(({ node, text }) =>
          printedLetters(spots(node, text, 0, 0))
        );
      },
      pull: (x, speed) => stringRef.current?.strike(x, speed),
      knock: (x, power) => {
        bar.setAttribute("data-knocked", "");
        stringRef.current?.strike(x, -900 - power * 900);
      },
      shake: (x, power) => stringRef.current?.strike(x, -220 - power * 320),
      restore: () => bar.removeAttribute("data-knocked"),
    };
    return () => {
      header.current = null;
    };
  }, [header]);

  const strike = useCallback(
    (x: number, speed: number) => stringRef.current?.strike(x, speed),
    []
  );
  const title = ITEMS.find((item) => item.target === active)?.title;

  return (
    <nav
      className="nav reveal-region"
      aria-label="Primary"
      ref={barRef}
      data-folded={folded}
      data-at={active}
    >
      <canvas ref={canvasRef} className="nav__glyphs" aria-hidden="true" />
      <div className="nav__links">
        {ITEMS.map((item) => (
          <NavItem
            key={item.label}
            {...item}
            current={item.target === active}
            onGo={go}
          />
        ))}
      </div>
      <button
        type="button"
        className="nav__fold"
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => tapRef.current(true)}
      >
        <span className="nav__title" data-nav-title>
          {title}
        </span>
        <span className="nav__side">
          <Count section={active} />
          <span data-nav-title>MENU</span>
        </span>
      </button>
      <NavString ref={stringRef} still={reducedMotion} />
      <Daylight strike={strike} />
    </nav>
  );
}

function Count({ section }: { section: string }) {
  return <span className="nav__count">{useCount(section)}</span>;
}
