"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useGlyph } from "@/components/glyph/GlyphContext";
import { HOLD } from "@/lib/glyph/config";
import { HoldTip, type HoldTipHandle } from "./HoldTip";
import { HorizonCanvas } from "./HorizonCanvas";

const TOUCH_HOLD = 2400;
/** Finger travel, in px, that turns a press into a swipe. */
const SLOP = 9;
const TIP = {
  first: "HOLD THE QUOTE, THEN THROW IT",
  /** They have held it but only let go. One more thing to find. */
  next: "HOLD AGAIN, AND THROW IT",
} as const;
const ARROWS: Record<string, { x: number; y: number }> = {
  ArrowLeft: { x: -1, y: -0.12 },
  ArrowRight: { x: 1, y: -0.12 },
  ArrowUp: { x: 0.12, y: -1 },
  ArrowDown: { x: 0.12, y: 1 },
};

export function Hero() {
  const { engine, introDone, horizon } = useGlyph();
  const sectionRef = useRef<HTMLElement>(null);
  const quoteRef = useRef<HTMLHeadingElement>(null);
  const releaseRef = useRef<number | null>(null);
  const pressRef = useRef<number | null>(null);
  const chargeRef = useRef(0);
  const holdingRef = useRef(false);
  /** Set from the first press until the quote stands again. */
  const busyRef = useRef(false);
  const overRef = useRef(false);
  const calmRef = useRef(false);
  const at = useRef({ x: 0, y: 0 });

  const [decomposed, setDecomposed] = useState(false);
  const [holding, setHolding] = useState(false);
  const [tip, setTip] = useState<"waiting" | "first" | "next" | "done">(
    "waiting",
  );
  const tipRef = useRef<HoldTipHandle>(null);

  useEffect(() => {
    calmRef.current = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (!introDone || calmRef.current) return;
    // Straight away. It is the first thing on the page worth knowing.
    const id = window.setTimeout(
      () => setTip((now) => (now === "waiting" ? "first" : now)),
      250,
    );
    return () => window.clearTimeout(id);
  }, [introDone]);

  const open = useCallback(() => {
    const e = engine();
    if (!e || !introDone || busyRef.current || calmRef.current) return;
    e.enterHero();
    setDecomposed(true);
  }, [engine, introDone]);

  const close = useCallback(() => {
    if (busyRef.current) return;
    engine()?.exitHero();
    setDecomposed(false);
  }, [engine]);

  const move = useCallback(
    (event: React.PointerEvent) => {
      if (!decomposed || busyRef.current) return;
      engine()?.pointer(event.clientX, event.clientY);
    },
    [decomposed, engine],
  );

  const down = useCallback(
    (event: React.PointerEvent) => {
      const e = engine();
      if (!e || !introDone || busyRef.current || calmRef.current) return;

      if (event.pointerType === "touch") {
        // No hover on touch, so a tap does both jobs: it opens the field and
        if (!decomposed) {
          e.enterHero();
          setDecomposed(true);
        }
        e.pointer(event.clientX, event.clientY);
        e.ripple(event.clientX, event.clientY);

        if (releaseRef.current) window.clearTimeout(releaseRef.current);
        releaseRef.current = window.setTimeout(close, TOUCH_HOLD);
        return;
      }

      e.ripple(event.clientX, event.clientY);
    },
    [close, decomposed, engine, introDone],
  );

  const grab = useCallback(
    (x: number, y: number) => {
      const e = engine();
      if (!e || !e.startHold(x, y)) return;
      if (releaseRef.current) window.clearTimeout(releaseRef.current);
      holdingRef.current = true;
      busyRef.current = true;
      setDecomposed(true);
      setHolding(true);

      const feed = () => {
        horizon.current?.gather(e.holdCharge());
        if (holdingRef.current) chargeRef.current = requestAnimationFrame(feed);
      };
      feed();
    },
    [engine, horizon],
  );

  const letGo = useCallback(
    (x?: number, y?: number, aim?: { x: number; y: number }, when?: number) => {
      if (pressRef.current) window.clearTimeout(pressRef.current);
      pressRef.current = null;
      if (!holdingRef.current) return;
      holdingRef.current = false;
      cancelAnimationFrame(chargeRef.current);

      const released = engine()?.endHold(
        () => {
          busyRef.current = false;
          setHolding(false);
          if (!overRef.current) close();
        },
        // The land feels the hit, not the throw.
        (hitX, hitY, power) =>
          horizon.current?.shock(hitX, hitY, 0.5 + power * 0.8),
        aim,
        when,
      );

      horizon.current?.gather(0);
      if (!released?.charge) return;
      if (released.thrown) {
        setTip("done");
        return;
      }
      setTip((now) => (now === "done" ? now : "next"));
      horizon.current?.shock(
        x ?? window.innerWidth / 2,
        y ?? window.innerHeight / 2,
        0.45 + released.charge * 0.75,
      );
    },
    [close, engine, horizon],
  );

  /** Something else took over (scroll, tab switch). Put the quote back at once. */
  const abandon = useCallback(() => {
    if (pressRef.current) window.clearTimeout(pressRef.current);
    pressRef.current = null;
    if (!busyRef.current) return;
    holdingRef.current = false;
    busyRef.current = false;
    setHolding(false);
    cancelAnimationFrame(chargeRef.current);
    horizon.current?.gather(0);
    close();
  }, [close, horizon]);

  const press = useCallback(
    (event: React.PointerEvent) => {
      if (
        !introDone ||
        busyRef.current ||
        calmRef.current ||
        event.button !== 0
      )
        return;
      const { clientX: x, clientY: y, pointerId } = event;
      at.current = { x, y };
      pressRef.current = window.setTimeout(() => {
        pressRef.current = null;
        // Captured only now. Any earlier and a plain click would pull hover off the quote.
        try {
          sectionRef.current?.setPointerCapture(pointerId);
        } catch {
          return; // Already released.
        }
        grab(at.current.x, at.current.y);
      }, HOLD.delay);
    },
    [grab, introDone],
  );

  const drag = useCallback(
    (event: React.PointerEvent) => {
      const { x, y } = at.current;
      if (
        pressRef.current &&
        Math.hypot(event.clientX - x, event.clientY - y) > SLOP
      ) {
        // Moving before it catches is a swipe or a drag, not a hold.
        window.clearTimeout(pressRef.current);
        pressRef.current = null;
      }
      at.current = { x: event.clientX, y: event.clientY };
      if (event.pointerType !== "touch" && !busyRef.current)
        tipRef.current?.follow(event.clientX, event.clientY);
      if (!holdingRef.current) return;
      // Fast moves arrive bundled. The samples inside are what a flick is made of.
      const bundled = event.nativeEvent.getCoalescedEvents?.() ?? [];
      for (const e of bundled.length ? bundled : [event.nativeEvent])
        engine()?.moveHold(e.clientX, e.clientY, e.timeStamp);
      horizon.current?.pointer(event.clientX, event.clientY);
    },
    [engine, horizon],
  );

  const lift = useCallback(
    (event: React.PointerEvent) => {
      // Let go before it caught: a click. The land still answers.
      if (pressRef.current)
        horizon.current?.shock(event.clientX, event.clientY, 0.38);
      letGo(event.clientX, event.clientY, undefined, event.timeStamp);
    },
    [horizon, letGo],
  );

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    // Once the quote is in hand, a moving finger carries it instead of scrolling.
    const onTouchMove = (event: TouchEvent) => {
      if (holdingRef.current && event.cancelable) event.preventDefault();
    };
    section.addEventListener("touchmove", onTouchMove, { passive: false });
    const onUp = () => letGo();
    window.addEventListener("pointerup", onUp);
    window.addEventListener("scroll", abandon, { passive: true });
    window.addEventListener("blur", abandon);
    window.addEventListener("resize", abandon);
    return () => {
      section.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("scroll", abandon);
      window.removeEventListener("blur", abandon);
      window.removeEventListener("resize", abandon);
      if (releaseRef.current) window.clearTimeout(releaseRef.current);
      if (pressRef.current) window.clearTimeout(pressRef.current);
      cancelAnimationFrame(chargeRef.current);
    };
  }, [abandon, letGo]);

  const centre = () => {
    const box = quoteRef.current?.getBoundingClientRect();
    return box
      ? { x: box.left + box.width / 2, y: box.top + box.height / 2 }
      : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  };

  return (
    <>
      <HorizonCanvas />
      <section
        className="hero reveal-region"
        ref={sectionRef}
        onPointerDown={press}
        onPointerMove={drag}
        onPointerUp={lift}
        onPointerCancel={() => letGo()}
        onPointerLeave={() => tipRef.current?.home()}
        onContextMenu={(e) => {
          if (busyRef.current || pressRef.current) e.preventDefault();
        }}
      >
        <h1
          className="hero__quote"
          ref={quoteRef}
          data-decomposed={decomposed}
          onPointerEnter={(e) => {
            overRef.current = e.pointerType !== "touch";
            if (e.pointerType !== "touch") open();
          }}
          onPointerMove={move}
          onPointerLeave={(e) => {
            overRef.current = false;
            if (e.pointerType !== "touch") close();
          }}
          onPointerDown={down}
        >
          {/*
          Two line sets, one per breakpoint. The hidden set has zero-size
          rects, and the sampler skips those, so the engine always measures
          exactly the lines on screen. This is why the quote can never wrap:
          a browser-inserted break would put the particles somewhere the real
          type is not, and the breaks are authored instead.
        */}
          <span className="hero__set hero__set--wide">
            <span
              className="hero__mark"
              aria-hidden="true"
              data-glyph-target
              data-glyph-hero
            >
              &ldquo;
            </span>
            <span
              className="hero__line hero__line--1"
              data-glyph-target
              data-glyph-hero
            >
              Everything will happen
            </span>
            <span
              className="hero__line hero__line--2"
              data-glyph-target
              data-glyph-hero
            >
              because I&rsquo;m going to
            </span>
            <span
              className="hero__line hero__line--3"
              data-glyph-target
              data-glyph-hero
            >
              make it happen.<span aria-hidden="true">&rdquo;</span>
            </span>
          </span>

          <span className="hero__set hero__set--narrow">
            <span
              className="hero__mark"
              aria-hidden="true"
              data-glyph-target
              data-glyph-hero
            >
              &ldquo;
            </span>
            <span className="hero__line" data-glyph-target data-glyph-hero>
              Everything
            </span>
            <span className="hero__line" data-glyph-target data-glyph-hero>
              will happen
            </span>
            <span className="hero__line" data-glyph-target data-glyph-hero>
              because I&rsquo;m
            </span>
            <span className="hero__line" data-glyph-target data-glyph-hero>
              going to
            </span>
            <span className="hero__line" data-glyph-target data-glyph-hero>
              make it
            </span>
            <span className="hero__line" data-glyph-target data-glyph-hero>
              happen.<span aria-hidden="true">&rdquo;</span>
            </span>
          </span>
        </h1>

        <HoldTip
          ref={tipRef}
          anchor={quoteRef}
          text={tip === "next" ? TIP.next : TIP.first}
          shown={!holding && (tip === "first" || tip === "next")}
          aria-label="Hold the quote, then throw it. Hold Space and press an arrow key."
          onFocus={() => tipRef.current?.home()}
          onKeyDown={(e) => {
            const aim = ARROWS[e.key];
            if (aim && holdingRef.current) {
              e.preventDefault();
              letGo(undefined, undefined, aim);
              return;
            }
            if (e.key !== " " && e.key !== "Enter") return;
            e.preventDefault();
            if (e.repeat || busyRef.current || calmRef.current || !introDone)
              return;
            const c = centre();
            horizon.current?.pointer(c.x, c.y);
            grab(c.x, c.y);
          }}
          onKeyUp={(e) => {
            if (e.key !== " " && e.key !== "Enter") return;
            e.preventDefault();
            const c = centre();
            letGo(c.x, c.y);
          }}
          onBlur={() => {
            // Only a hold in progress. A mouse press also blurs this, and must survive it.
            if (holdingRef.current) letGo();
          }}
        />
      </section>
    </>
  );
}
