"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef } from "react";
import { PixelBehaviour } from "@/lib/glyph/behaviours/pixel";
import { GlyphSurface } from "@/lib/glyph/surface";
import { paper } from "@/lib/theme";
import portrait from "@/public/portrait.jpg";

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

    const surface = new GlyphSurface(canvas, { capacity: 1, color: paper() });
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
      <Image
        ref={imgRef}
        src={portrait}
        alt="Malvin Jonathan"
        className="block__photo"
        sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 30vw"
        draggable={false}
      />
      <canvas ref={canvasRef} className="block__canvas" aria-hidden="true" />
    </figure>
  );
}
