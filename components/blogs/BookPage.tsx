"use client";

import { useCallback, useEffect, useRef } from "react";
import { useScramble } from "@/lib/scramble";
import type { Page } from "@/lib/blogs/content";

/*
  Class prefix is `bpage`, deliberately not `page`: the landing viewport is already `.page`,
  and a notebook rule declared later in the stylesheet silently repainted the whole landing page light.
*/

export interface Stroke {
  points: number[];
  erase: boolean;
  width: number;
}

export type StrokeStore = Map<string, Stroke[]>;

const PENCIL_W = 0.0035;
const ERASER_W = 0.045;

function Scrambled({ text, className }: { text: string; className?: string }) {
  const { ref, start } = useScramble(text);
  return (
    <span
      ref={ref as React.RefObject<HTMLSpanElement>}
      className={className}
      onPointerEnter={(e) => {
        if (e.pointerType !== "touch") start();
      }}
    >
      {text}
    </span>
  );
}

export function BookPage({
  page,
  strokes,
  drawable,
  onDrawStart,
  onDrawEnd,
  side,
}: {
  page: Page;
  strokes: StrokeStore;
  drawable: boolean;
  onDrawStart: () => void;
  onDrawEnd: () => void;
  side: "left" | "right";
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const active = useRef<Stroke | null>(null);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;

    const rect = box.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.floor(rect.width * dpr);
    const h = Math.floor(rect.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const ink =
      getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() ||
      "#181816";

    for (const stroke of strokes.get(page.id) ?? []) {
      ctx.globalCompositeOperation = stroke.erase ? "destination-out" : "source-over";
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1, stroke.width * rect.width);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (let i = 0; i < stroke.points.length; i += 2) {
        const x = stroke.points[i] * rect.width;
        const y = stroke.points[i + 1] * rect.height;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      if (stroke.points.length === 2) {
        ctx.lineTo(
          stroke.points[0] * rect.width + 0.01,
          stroke.points[1] * rect.height
        );
      }
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";
  }, [page.id, strokes]);

  useEffect(() => {
    redraw();
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(redraw);
    observer.observe(box);
    return () => observer.disconnect();
  }, [redraw]);

  const toLocal = (event: React.PointerEvent): [number, number] | null => {
    const box = boxRef.current;
    if (!box) return null;
    const r = box.getBoundingClientRect();
    return [(event.clientX - r.left) / r.width, (event.clientY - r.top) / r.height];
  };

  const down = (event: React.PointerEvent) => {
    if (!drawable || event.pointerType === "touch") return;
    if (event.button !== 0 && event.button !== 2) return;

    const at = toLocal(event);
    if (!at) return;

    event.preventDefault();
    (event.target as Element).setPointerCapture?.(event.pointerId);

    const erase = event.button === 2;
    const stroke: Stroke = {
      points: [at[0], at[1]],
      erase,
      width: erase ? ERASER_W : PENCIL_W,
    };
    active.current = stroke;

    const list = strokes.get(page.id) ?? [];
    list.push(stroke);
    strokes.set(page.id, list);

    onDrawStart();
    redraw();
  };

  const move = (event: React.PointerEvent) => {
    const stroke = active.current;
    if (!stroke) return;
    if (event.buttons === 0) {
      up(event);
      return;
    }
    const at = toLocal(event);
    if (!at) return;

    const n = stroke.points.length;
    const dx = at[0] - stroke.points[n - 2];
    const dy = at[1] - stroke.points[n - 1];
    if (dx * dx + dy * dy < 0.000004) return;

    stroke.points.push(at[0], at[1]);
    redraw();
  };

  const up = (event: React.PointerEvent) => {
    if (!active.current) return;
    active.current = null;
    (event.target as Element).releasePointerCapture?.(event.pointerId);
    onDrawEnd();
  };

  return (
    <div className="bpage" data-side={side} ref={boxRef}>
      <div className="bpage__rules" aria-hidden="true" />

      <div className="bpage__content">
        {page.kind === "intro" ? (
          <>
            <h3 className="bpage__lede">
              <Scrambled text="my blogs" />
            </h3>
            <p className="bpage__note">
              A running notebook. Entries are added as they are written.
            </p>
          </>
        ) : null}

        {page.kind === "post" ? (
          <>
            <p className="bpage__index">
              <Scrambled text={String(page.index + 1).padStart(2, "0")} />
            </p>
            <h3 className="bpage__title">
              <Scrambled text={page.post.title} />
            </h3>
            <p className="bpage__meta">
              <Scrambled
                text={[page.post.date, page.post.category]
                  .filter(Boolean)
                  .join("  /  ")}
              />
            </p>
            {page.post.excerpt ? (
              <p className="bpage__excerpt">{page.post.excerpt}</p>
            ) : null}
            <hr className="bpage__rule" />
            {page.post.content?.map((paragraph, i) => (
              <p className="bpage__body" key={i}>
                {paragraph}
              </p>
            ))}
          </>
        ) : null}
      </div>

      <canvas
        ref={canvasRef}
        className="bpage__ink"
        data-drawable={drawable}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onContextMenu={(e) => e.preventDefault()}
      />
    </div>
  );
}
