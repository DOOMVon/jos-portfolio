"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { GlyphProvider } from "@/components/glyph/GlyphContext";
import { GlyphEngine } from "@/lib/glyph/engine";
import type { Horizon } from "@/lib/glyph/horizon";
import { SESSION_KEY, type Phase } from "@/lib/glyph/config";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

type Status = "pending" | "running" | "reduced" | "done";
type Mount = "intro" | "idle" | "none";

export function IntroSequence({
  nav,
  landing,
  children,
}: {
  /*
    Rendered outside .page because it is fixed and .page creates a stacking context at z-index 1
    -- a fixed bar inside it would paint behind every section below, all of which sit at 3.
  */
  nav: React.ReactNode;
  landing: React.ReactNode;
  children?: React.ReactNode;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GlyphEngine | null>(null);
  const horizonRef = useRef<Horizon | null>(null);

  const [status, setStatus] = useState<Status>("pending");
  const [mount, setMount] = useState<Mount>("none");
  const [revealed, setRevealed] = useState(false);
  const [phase, setPhase] = useState<Phase>("loading");

  useIsomorphicLayoutEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const seen = window.sessionStorage.getItem(SESSION_KEY) === "1";

    if (seen) {
      setStatus("done");
      setRevealed(true);
      setMount("idle");
    } else if (reduced) {
      setStatus("reduced");
      setMount("none");
    } else {
      setStatus("running");
      setMount("intro");
    }
  }, []);

  useEffect(() => {
    if (status !== "reduced") return;
    const id = window.setTimeout(() => {
      setRevealed(true);
      setStatus("done");
      window.sessionStorage.setItem(SESSION_KEY, "1");
    }, 420);
    return () => window.clearTimeout(id);
  }, [status]);

  useEffect(() => {
    if (mount === "none") return;
    const canvas = canvasRef.current;
    const page = pageRef.current;
    if (!canvas || !page) return;

    const engine = new GlyphEngine(canvas, {
      getRevealElements: () => [
        ...Array.from(page.querySelectorAll<HTMLElement>("[data-glyph-target]")),
        ...Array.from(
          navRef.current?.querySelectorAll<HTMLElement>("[data-glyph-target]") ?? []
        ),
      ],
      getHeroElements: () =>
        Array.from(page.querySelectorAll<HTMLElement>("[data-glyph-hero]")),
      skipIntro: mount === "idle",
      floorAt: (seed) => horizonRef.current?.floor(seed) ?? window.innerHeight * 0.9,
      onPhase: (next) => {
        setPhase(next);
        // landing on it, so the handoff has no seam.
        if (next === "reveal") setRevealed(true);
        if (next === "idle") {
          setStatus("done");
          window.sessionStorage.setItem(SESSION_KEY, "1");
        }
      },
    });

    engineRef.current = engine;

    let cancelled = false;
    // Wait for the real faces. Building the atlas against a fallback font
    const ready = document.fonts?.ready ?? Promise.resolve();
    ready.then(() => {
      if (cancelled) return;
      engine.start();
    });

    return () => {
      cancelled = true;
      engine.destroy();
      engineRef.current = null;
    };
  }, [mount]);

  useEffect(() => {
    const locked = status === "running" || status === "reduced";
    document.body.dataset.intro = locked ? "running" : "done";
    return () => {
      document.body.dataset.intro = "done";
    };
  }, [status]);

  const skip = useCallback(() => {
    engineRef.current?.skip();
  }, []);

  const api = useMemo(
    () => ({
      engine: () => engineRef.current,
      introDone: status === "done",
      revealed,
      horizon: horizonRef,
    }),
    [status, revealed]
  );

  const introRunning = status === "running" || status === "reduced";
  const canSkip = status === "running" && phase === "field";

  return (
    <GlyphProvider value={api}>
      <a className="skip-link" href="#malvin">
        Skip to content
      </a>

      {/* Same reveal gate as the landing, so the bar still fades up with it. */}
      <div className="nav-host" data-revealed={revealed} ref={navRef}>
        {nav}
      </div>

      <main>
        <div className="page" data-revealed={revealed} ref={pageRef}>
          {landing}
        </div>

        {children}
      </main>

      <canvas
        ref={canvasRef}
        className="glyph-canvas"
        data-interactive={canSkip}
        aria-hidden="true"
        onClick={skip}
      />

      {status === "reduced" && !revealed ? (
        <div className="reduced-wordmark" aria-hidden="true">
          JO&rsquo;S PORTFOLIO
        </div>
      ) : null}

      {introRunning ? (
        <button
          type="button"
          className="intro-skip"
          onClick={skip}
          style={{ opacity: canSkip ? 1 : 0 }}
          tabIndex={canSkip ? 0 : -1}
        >
          Skip intro
        </button>
      ) : null}
    </GlyphProvider>
  );
}
