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
import type { HeaderHandle } from "@/lib/header";
import { SESSION_KEY, type Phase } from "@/lib/glyph/config";
import { prefersReducedMotion } from "@/lib/media";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

type Status = "pending" | "running" | "reduced" | "done";
type Mount = "intro" | "idle" | "none";

/** Whoever blocks cookies blocks this too, and simply gets the opening every time. */
function introSeen(): boolean {
  try {
    return window.sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberIntro(): void {
  try {
    window.sessionStorage.setItem(SESSION_KEY, "1");
  } catch {
    // See above.
  }
}

export function IntroSequence({
  nav,
  landing,
  children,
}: {
  /** Kept outside .page, or it would sit behind the sections. */
  nav: React.ReactNode;
  landing: React.ReactNode;
  children?: React.ReactNode;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GlyphEngine | null>(null);
  const horizonRef = useRef<Horizon | null>(null);
  const headerRef = useRef<HeaderHandle | null>(null);
  const finaleRef = useRef<{ skip: () => void } | null>(null);

  const [status, setStatus] = useState<Status>("pending");
  const [mount, setMount] = useState<Mount>("none");
  const [revealed, setRevealed] = useState(false);
  const [phase, setPhase] = useState<Phase>("loading");

  useIsomorphicLayoutEffect(() => {
    const reduced = prefersReducedMotion();
    // Whoever follows a link to a section wants that section, not the opening.
    const seen = introSeen() || window.location.hash.length > 1;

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
      rememberIntro();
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
      header: () => headerRef.current,
      skipIntro: mount === "idle",
      floorAt: (seed) => horizonRef.current?.floor(seed) ?? window.innerHeight * 0.9,
      onPhase: (next) => {
        setPhase(next);
        if (next === "reveal") setRevealed(true);
        if (next === "idle") {
          setStatus("done");
          rememberIntro();
        }
      },
    });

    engineRef.current = engine;

    let cancelled = false;
    // The atlas has to be drawn with the real fonts.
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
      header: headerRef,
      finale: finaleRef,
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

      <div className="nav-host" data-revealed={revealed} ref={navRef}>
        {nav}
      </div>

      <main>
        <div className="page" id="top" data-revealed={revealed} ref={pageRef}>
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
