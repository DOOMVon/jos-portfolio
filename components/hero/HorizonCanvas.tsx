"use client";

import { useEffect, useRef } from "react";
import { useGlyph } from "@/components/glyph/GlyphContext";
import { Horizon } from "@/lib/glyph/horizon";

/** Mounts the landscape behind the landing and shares it with the hero. */
export function HorizonCanvas() {
  const { revealed, horizon } = useGlyph();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !revealed) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    let land: Horizon | null = null;
    let cancelled = false;

    const onPointer = (event: PointerEvent) => {
      if (event.pointerType !== "touch")
        land?.pointer(event.clientX, event.clientY);
    };

    document.fonts.ready.then(() => {
      if (cancelled) return;
      land = new Horizon(canvas, {
        getQuiet: () =>
          Array.from(
            document.querySelectorAll<HTMLElement>(
              "[data-glyph-hero], .hero__hold",
            ),
          ),
        reducedMotion,
      });
      horizon.current = land;
      land.rise();
    });
    window.addEventListener("pointermove", onPointer, { passive: true });

    return () => {
      cancelled = true;
      window.removeEventListener("pointermove", onPointer);
      land?.destroy();
      horizon.current = null;
    };
  }, [revealed, horizon]);

  return <canvas ref={canvasRef} className="horizon" aria-hidden="true" />;
}
