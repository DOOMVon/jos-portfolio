"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal, flushSync } from "react-dom";
import { CLOSE_MS, OPEN_MS, AssembleBehaviour } from "@/lib/glyph/behaviours/assemble";
import type { Spot } from "@/lib/glyph/behaviours/card";
import { PRINT } from "@/lib/glyph/config";
import { isReady, Print } from "@/lib/glyph/print";
import { GlyphSurface } from "@/lib/glyph/surface";
import { sampleElements } from "@/lib/glyph/targets/textMask";
import { createLoop } from "@/lib/glyph/ticker";
import { ink, token } from "@/lib/theme";

/** Lays `el` over `to` without changing its layout. */
function over(el: Element, to: { x: number; y: number; w: number; h: number }): string {
  const box = el.getBoundingClientRect();
  const dx = to.x - (box.left + box.width / 2);
  const dy = to.y - (box.top + box.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${to.w / box.width}, ${to.h / box.height})`;
}

const centred = ({ left, top, width: w, height: h }: DOMRect) => ({
  x: left + w / 2,
  y: top + h / 2,
  w,
  h,
});

/** Letters the text is written with, at most. */
const CAPACITY = 2600;
/** How long a picture takes to come apart before it starts writing. */
const BURST_MS = 260;

/** Whether the entry that lets the back button close the sheet is in the history. */
let entered = false;
/** Whether that entry is being taken out again by the sheet itself. */
let leaving = false;

/** Undoes the entry once the sheet closes by any other way than the back button. */
function leaveEntry(): void {
  if (!entered) return;
  entered = false;
  leaving = true;
  const done = () => {
    window.history.scrollRestoration = "auto";
    // After every other listener has seen it.
    setTimeout(() => (leaving = false));
  };
  window.addEventListener("popstate", done, { once: true });
  window.history.back();
}

export interface SheetHandle {
  /** Writes the letters of this page into the next one. `swap` puts that page in. */
  turn: (swap: () => void) => void;
}

/**
 * A sheet of paper that grows out of `card` and folds back into it.
 * Anything inside marked `data-travel` folds back into the card as well.
 */
export function PaperSheet({
  label,
  name,
  card,
  letters,
  lettersNow,
  lettersFrom,
  burst,
  wide = false,
  onBegin,
  onClosed,
  reducedMotion,
  children,
  ref,
}: {
  label: string;
  name: string;
  card: HTMLElement;
  /** Where the title was printed when this opened, and where it goes back to. */
  letters: Spot[];
  lettersNow: () => Spot[];
  /** The colour the title is printed in outside, if not ink. */
  lettersFrom?: string;
  /** A picture on the card whose letters write the text. */
  burst?: HTMLImageElement;
  wide?: boolean;
  /** The sheet has started to grow. */
  onBegin?: () => void;
  onClosed: () => void;
  reducedMotion: boolean;
  children: ReactNode;
  ref?: Ref<SheetHandle>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const burstRef = useRef<HTMLCanvasElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const surfaceRef = useRef<GlyphSurface | null>(null);
  const behaviourRef = useRef<AssembleBehaviour | null>(null);
  const closingRef = useRef(false);
  const watchRef = useRef(() => {});
  const turnedRef = useRef(false);
  /** The page may turn while the sheet is open, and the sheet folds back into the last one. */
  const latest = useRef({ card, lettersNow, onBegin, onClosed });
  useLayoutEffect(() => {
    latest.current = { card, lettersNow, onBegin, onClosed };
  });

  const [revealed, setRevealed] = useState(reducedMotion);
  const [flipped, setFlipped] = useState(reducedMotion);

  /** Moves the sheet and the title between the card and the popup. */
  const travel = useCallback(
    (back: boolean, title: Spot[]) => {
      const sheet = sheetRef.current;
      const heading = titleRef.current;
      if (!sheet || !heading) return;
      const options: KeyframeAnimationOptions = {
        duration: back ? CLOSE_MS : OPEN_MS,
        delay: !back && burst ? BURST_MS : 0,
        easing: token(back ? "--ease-inout" : "--ease-out", "ease-out"),
        fill: "both",
      };
      const go = (el: Element, transform: string, color?: string) => {
        const ends: Keyframe[] = [{ transform }, { transform: "none" }];
        if (color) {
          ends[0].color = color;
          ends[1].color = ink();
        }
        el.animate(back ? ends.reverse() : ends, options);
      };
      const from = centred(latest.current.card.getBoundingClientRect());
      go(sheet, over(sheet, from));
      if (back) {
        panelRef.current
          ?.querySelectorAll("[data-travel]")
          .forEach((el) => go(el, over(el, from)));
      }
      const size = parseFloat(getComputedStyle(heading).fontSize);
      heading.querySelectorAll("span").forEach((letter, i) => {
        const spot = title[i];
        if (!spot) return;
        const { width, height } = letter.getBoundingClientRect();
        const scale = spot.size / size;
        go(
          letter,
          over(letter, { x: spot.x, y: spot.y, w: width * scale, h: height * scale }),
          lettersFrom
        );
      });
    },
    [burst, lettersFrom]
  );

  const opening = useRef({ travel, letters });
  useLayoutEffect(() => {
    if (reducedMotion) return;
    opening.current.travel(false, opening.current.letters);
    setFlipped(true);
  }, [reducedMotion]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      const home = latest.current.card.parentElement;
      const back = turnedRef.current ? home?.querySelector("button") : opener;
      back?.focus({ preventScroll: true });
    };
  }, []);

  const fold = useCallback(() => {
    const surface = surfaceRef.current;
    const behaviour = behaviourRef.current;
    if (closingRef.current) return;
    closingRef.current = true;
    if (reducedMotion || !surface || !behaviour || behaviour.state === "idle") {
      latest.current.onClosed();
      return;
    }
    const panel = panelRef.current;
    panel?.scrollTo({ top: 0 });
    if (panel) panel.dataset.closing = "true";
    setRevealed(false);
    setFlipped(false);
    travel(true, latest.current.lettersNow());
    const box = latest.current.card.getBoundingClientRect();
    const { left: x, top: y, width: w, height: h } = box;
    behaviour.close(surface, performance.now(), { x, y, w, h });
    surface.run();
    watchRef.current();
  }, [reducedMotion, travel]);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    leaveEntry();
    fold();
  }, [fold]);

  // The back button closes the sheet instead of leaving the page.
  useEffect(() => {
    // Set on both entries, or going back would undo the scrolling of a turned page.
    window.history.scrollRestoration = "manual";
    if (!entered) window.history.pushState(null, "");
    entered = true;
    const onBack = () => {
      if (leaving) return;
      entered = false;
      fold();
    };
    // A reload should still find its place.
    const onLeave = () => {
      window.history.scrollRestoration = "auto";
    };
    window.addEventListener("popstate", onBack);
    window.addEventListener("pagehide", onLeave);
    return () => {
      window.removeEventListener("popstate", onBack);
      window.removeEventListener("pagehide", onLeave);
      window.history.scrollRestoration = "auto";
    };
  }, [fold]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
      if (e.key === "Tab") {
        const panel = panelRef.current;
        if (!panel) return;
        e.preventDefault();
        const stops = [
          panel,
          ...panel.querySelectorAll<HTMLElement>("button, a[href]"),
        ];
        const at = stops.indexOf(document.activeElement as HTMLElement);
        const step = e.shiftKey ? -1 : 1;
        stops[(Math.max(0, at) + step + stops.length) % stops.length].focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestClose]);

  const targets = (extra = "") =>
    Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>(`[data-glyph-target]${extra}`) ??
        []
    );

  useEffect(() => {
    const canvas = canvasRef.current;
    const veil = burstRef.current;
    const from = latest.current;
    if (reducedMotion || !canvas) {
      from.onBegin?.();
      return;
    }

    const surface = new GlyphSurface(canvas, { capacity: CAPACITY, color: ink() });
    const behaviour = new AssembleBehaviour();
    surface.mount();
    surface.setBehaviour(behaviour);
    surfaceRef.current = surface;
    behaviourRef.current = behaviour;

    const watch = createLoop(() => {
      if (behaviour.textReveal > 0.2 && !closingRef.current) setRevealed(true);
      if (behaviour.state === "open") {
        surface.stop();
        watch.sleep();
      }
      if (behaviour.state === "idle") {
        watch.sleep();
        latest.current.onClosed();
      }
    });
    watchRef.current = watch.wake;

    const { left, top, width: w, height: h } = from.card.getBoundingClientRect();
    const x = left + from.card.clientLeft;
    const y = top + from.card.clientTop;
    const write = (origins?: Array<{ x: number; y: number }>) => {
      const rect = { x: left, y: top, w, h };
      behaviour.open(surface, targets(), rect, performance.now(), origins);
      surface.run();
      watch.wake();
      latest.current.onBegin?.();
    };

    let print: Print | null = null;
    if (burst && veil && isReady(burst)) {
      const { bleed, breaks } = PRINT;
      const [cw, ch] = [from.card.clientWidth, from.card.clientHeight];
      veil.style.left = `${x - bleed}px`;
      veil.style.top = `${y - bleed}px`;
      veil.style.width = `${cw + bleed * 2}px`;
      veil.style.height = `${ch + bleed * 2}px`;
      print = new Print(veil, true);
      print.resize(cw, ch);
      print.pair(burst, burst);
      const letters = print.brightest(burst, CAPACITY);
      print.play(0, breaks, BURST_MS, () =>
        write(letters.map((letter) => ({ x: x + letter.x, y: y + letter.y })))
      );
    } else write();

    return () => {
      print?.clear();
      watch.sleep();
      surface.destroy();
      surfaceRef.current = null;
      behaviourRef.current = null;
    };
  }, [reducedMotion, burst]);

  useImperativeHandle(ref, () => ({
    turn: (swap) => {
      const panel = panelRef.current;
      const sheet = sheetRef.current;
      const surface = surfaceRef.current;
      const behaviour = behaviourRef.current;
      if (!panel || !sheet || closingRef.current) return;
      turnedRef.current = true;
      if (reducedMotion || !surface || !behaviour) {
        flushSync(swap);
        panel.scrollTo({ top: 0 });
        panel.focus({ preventScroll: true });
        return;
      }
      if (behaviour.state !== "open") return;

      const { top, bottom } = panel.getBoundingClientRect();
      const old = sampleElements(targets(), CAPACITY);
      const origins: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < old.count; i++) {
        const [x, y] = [old.x[i], old.y[i]];
        if (y > top && y < bottom) origins.push({ x, y });
      }
      const size = centred(sheet.getBoundingClientRect());
      // While it still scrolls. Closed off for the letters, it would keep its place.
      panel.scrollTo({ top: 0 });
      panel.dataset.turning = "true";
      flushSync(() => {
        setRevealed(false);
        swap();
      });
      panel.focus({ preventScroll: true });
      sheet.animate([{ transform: over(sheet, size) }, { transform: "none" }], {
        duration: OPEN_MS,
        easing: token("--ease-out", "ease-out"),
      });
      const rect = { x: size.x, y: size.y, w: 1, h: 1 };
      behaviour.open(
        surface,
        targets(", .overlay__title"),
        rect,
        performance.now(),
        origins
      );
      surface.run();
      watchRef.current();
    },
  }));

  // In a portal so Works cannot paint over it.
  return createPortal(
    <div
      className="overlay"
      data-flipped={flipped}
      onPointerDown={(event) => {
        // Until the text is there, a second click belongs to a double click on the card.
        if (!revealed || panelRef.current?.contains(event.target as Node)) return;
        requestClose();
      }}
    >
      <canvas ref={canvasRef} className="overlay__canvas" aria-hidden="true" />
      <div className="overlay__frame" data-wide={wide}>
        <div ref={sheetRef} className="overlay__sheet" aria-hidden="true" />

        <div
          ref={panelRef}
          className="overlay__panel"
          data-revealed={revealed}
          role="dialog"
          aria-modal="true"
          aria-label={name}
          tabIndex={-1}
        >
          <div className="overlay__head">
            <h2 ref={titleRef} className="overlay__title" aria-label={name}>
              {label.split(" ").map((word, i) => (
                <Fragment key={i}>
                  {i > 0 ? " " : null}
                  {[...word].map((letter, k) => (
                    <span key={k} aria-hidden="true">
                      {letter}
                    </span>
                  ))}
                </Fragment>
              ))}
            </h2>
            <button type="button" className="overlay__close" onClick={requestClose}>
              CLOSE
            </button>
          </div>
          {children}
        </div>
      </div>
      {burst ? (
        <canvas ref={burstRef} className="overlay__burst" aria-hidden="true" />
      ) : null}
    </div>,
    document.body
  );
}
