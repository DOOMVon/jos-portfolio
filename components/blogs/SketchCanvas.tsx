"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { fetchLeaf } from "@/lib/foil";
import type { Sketch, Tool } from "@/lib/sketch/sketch";
import { savedLines, saveLines } from "@/lib/sketch/store";

export interface SketchHandle {
  show: () => void;
  clear: () => void;
}

/** A sheet you can draw on. With a scene, what you draw becomes part of it. */
export function SketchCanvas({
  page,
  scene = null,
  label,
  near,
  live,
  auto,
  tool,
  ref,
}: {
  page: string;
  scene?: string | null;
  label?: string;
  /** Close enough to be worth preparing. */
  near: boolean;
  /** Open in front of the reader. */
  live: boolean;
  /** Shows how it works the first time. */
  auto: boolean;
  /** Fingers only draw while one is chosen, so they can still scroll. */
  tool: Tool | null;
  ref?: Ref<SketchHandle>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sketchRef = useRef<Sketch | null>(null);
  const drawing = useRef(false);
  const state = useRef({ live, auto });

  useImperativeHandle(ref, () => ({
    show: () => sketchRef.current?.show(),
    clear: () => sketchRef.current?.clear(),
  }));

  useEffect(() => {
    state.current = { live, auto };
    sketchRef.current?.setLive(live, auto);
  }, [live, auto]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!near || !canvas) return;
    let cancelled = false;
    const fit = () => {
      sketchRef.current?.resize(canvas.clientWidth, canvas.clientHeight);
    };
    const observer = new ResizeObserver(fit);
    const start = async () => {
      const [{ createSketch }] = await Promise.all([
        import("@/lib/sketch/scenes"),
        document.fonts.ready,
        fetchLeaf(),
      ]);
      if (cancelled) return;
      if (!sketchRef.current) {
        const sketch = createSketch(canvas, scene);
        sketchRef.current = sketch;
        fit();
        sketch.load(savedLines(page));
        sketch.onKeep = (lines) => saveLines(page, lines);
      }
      fit();
      sketchRef.current.setLive(state.current.live, state.current.auto);
      observer.observe(canvas);
    };
    // Without a connection there is no pencil, but the page can still be read.
    start().catch(() => {});
    return () => {
      cancelled = true;
      observer.disconnect();
      sketchRef.current?.release();
    };
  }, [near, page, scene]);

  // The wheel would turn the page away from under the pencil.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      if (drawing.current && event.buttons > 0) event.preventDefault();
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  }, []);

  const at = (event: { clientX: number; clientY: number }): [number, number] => {
    const { left, top } = canvasRef.current!.getBoundingClientRect();
    return [event.clientX - left, event.clientY - top];
  };

  const down = (event: React.PointerEvent) => {
    const touch = event.pointerType === "touch";
    if (!live || (touch && !tool)) return;
    if (event.button !== 0 && event.button !== 2) return;
    event.preventDefault();
    event.stopPropagation();
    canvasRef.current?.setPointerCapture(event.pointerId);
    drawing.current = true;
    sketchRef.current?.begin(
      ...at(event),
      event.button === 2 ? "eraser" : (tool ?? "pencil")
    );
  };

  const move = (event: React.PointerEvent) => {
    if (!drawing.current) return;
    if (event.buttons === 0) {
      up();
      return;
    }
    const all = event.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const each of all.length > 0 ? all : [event]) {
      sketchRef.current?.move(...at(each));
    }
  };

  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    sketchRef.current?.end();
  };

  return (
    <canvas
      ref={canvasRef}
      className="sketch"
      data-live={live}
      data-tool={tool ?? "none"}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onContextMenu={(event) => event.preventDefault()}
    />
  );
}
