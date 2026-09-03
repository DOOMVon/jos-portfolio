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
import { SESSION_KEY, type Phase } from "@/lib/glyph/config";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

type Status = "pending" | "running" | "reduced" | "done";
/**
 * What to mount the engine as, decided once. Kept separate from `status` so
 * the intro finishing does not tear down and rebuild the engine the hero
 * depends on.
 */
type Mount = "intro" | "idle" | "none";

/**
 * Owns the intro.
 *
 * The landing page is always in the DOM. It is invisible during the intro
 * because the engine measures its real text nodes to build the reveal
 * targets: you cannot land particles on typography that has not been laid
 * out yet. Regions fade in as the particles arrive on them.
 */
export function IntroSequence({
  nav,
  landing,
  children,
}: {
  /**
   * The navigation. Rendered outside .page because it is fixed and .page
   * creates a stacking context at z-index 1 -- a fixed bar inside it would
   * paint behind every section below, all of which sit at 3. It still shares
   * the landing's reveal state and is still measured for the intro's targets,
   * so nothing about Part 1's behaviour changes.
   */
  nav: React.ReactNode;
  /** The landing viewport. Measured by the engine to build reveal targets. */
  landing: React.ReactNode;
  /** Everything below the fold. Outside .page so it scrolls normally. */
  children?: React.ReactNode;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GlyphEngine | null>(null);

  const [status, setStatus] = useState<Status>("pending");
  const [mount, setMount] = useState<Mount>("none");
  const [revealed, setRevealed] = useState(false);
  const [phase, setPhase] = useState<Phase>("loading");

  // Decide before paint so a returning visitor never sees a blank frame.
  useIsomorphicLayoutEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const seen = window.sessionStorage.getItem(SESSION_KEY) === "1";

    if (seen) {
      // Same session, intro already played. The engine still mounts, in idle,
      // because the hero interaction is not part of the intro.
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

  // Reduced motion: hold the wordmark briefly, then cross-fade. No physics,
  // no particles, same narrative beat.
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
      onPhase: (next) => {
        setPhase(next);
        // The real text starts fading up while the particles are still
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
    // would bake the wrong glyph shapes into the entire sequence.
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

  // Lock page scroll until the intro resolves, then release it so the user
  // can continue naturally into the Malvin section.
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
    () => ({ engine: () => engineRef.current, introDone: status === "done" }),
    [status]
  );

  const introRunning = status === "running" || status === "reduced";
  const canSkip = status === "running" && phase === "field";

  return (
    <GlyphProvider value={api}>
      {/* Same reveal gate as the landing, so the bar still fades up with it. */}
      <div className="nav-host" data-revealed={revealed} ref={navRef}>
        {nav}
      </div>

      <div className="page" data-revealed={revealed} ref={pageRef}>
        {landing}
      </div>

      {children}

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
