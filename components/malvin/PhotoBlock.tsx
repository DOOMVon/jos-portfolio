"use client";

import { useCallback, useEffect, useRef } from "react";
import { PixelBehaviour } from "@/lib/glyph/behaviours/pixel";
import { GlyphSurface } from "@/lib/glyph/surface";

/**
 * The portrait block.
 *
 * The photograph itself is a plain <img> held in greyscale by a CSS filter,
 * so it is always visible, always accessible, and costs nothing when idle.
 * The canvas above it paints the character-pixel reconstruction only inside
 * the disc around the cursor.
 */
export function PhotoBlock({ reducedMotion }: { reducedMotion: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const surfaceRef = useRef<GlyphSurface | null>(null);
  const pixelRef = useRef<PixelBehaviour | null>(null);
  const releaseRef = useRef<number | null>(null);

  useEffect(() => {
    if (reducedMotion) return;
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;

    const fg =
      getComputedStyle(document.documentElement).getPropertyValue("--fg").trim() ||
      "#f5f5f0";

    // capacity 1: this behaviour paints directly rather than using particles,
    // but the surface still owns sizing, DPR and the ticker subscription.
    const surface = new GlyphSurface(canvas, { capacity: 1, color: fg });
    const pixel = new PixelBehaviour();

    const attach = () => pixel.setImage(img);
    if (img.complete && img.naturalWidth > 0) attach();
    else img.addEventListener("load", attach, { once: true });

    surface.mount();
    surface.setBehaviour(pixel);
    surfaceRef.current = surface;
    pixelRef.current = pixel;

    return () => {
      img.removeEventListener("load", attach);
      surface.destroy();
      surfaceRef.current = null;
      pixelRef.current = null;
    };
  }, [reducedMotion]);

  const move = useCallback((event: React.PointerEvent) => {
    const s = surfaceRef.current;
    const canvas = canvasRef.current;
    if (!s || !canvas) return;
    const r = canvas.getBoundingClientRect();
    s.pointer(event.clientX - r.left, event.clientY - r.top, true);
  }, []);

  const enter = useCallback(() => {
    pixelRef.current?.enter();
    surfaceRef.current?.run();
  }, []);

  const leave = useCallback(() => {
    pixelRef.current?.leave();
    surfaceRef.current?.pointer(-9999, -9999, false);
  }, []);

  return (
    <figure
      className="block block--photo"
      onPointerEnter={(e) => {
        if (e.pointerType !== "touch") enter();
      }}
      onPointerMove={move}
      onPointerLeave={(e) => {
        if (e.pointerType !== "touch") leave();
      }}
      onPointerDown={(e) => {
        // Touch has no hover: a tap lights the region and releases itself.
        if (e.pointerType !== "touch") return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const r = canvas.getBoundingClientRect();
        surfaceRef.current?.pointer(e.clientX - r.left, e.clientY - r.top, true);
        enter();
        if (releaseRef.current) window.clearTimeout(releaseRef.current);
        releaseRef.current = window.setTimeout(leave, 2400);
      }}
    >
      <img
        ref={imgRef}
        src="/portrait.jpg"
        alt="Malvin Jonathan"
        className="block__photo"
        width={900}
        height={900}
        draggable={false}
      />
      <canvas ref={canvasRef} className="block__canvas" aria-hidden="true" />
    </figure>
  );
}
