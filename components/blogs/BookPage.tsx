"use client";

import { useCallback, useEffect, useRef } from "react";
import { useScramble } from "@/lib/scramble";
import type { Page } from "@/lib/blogs/content";
import { ink } from "@/lib/theme";

// Styled as .bpage. The landing already uses .page.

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

function drawStroke(
  ctx: CanvasRenderingContext2D,
  { points, erase, width }: Stroke,
  from: number,
  w: number,
  h: number
): void {
  ctx.globalCompositeOperation = erase ? "destination-out" : "source-over";
  ctx.strokeStyle = ink();
  ctx.lineWidth = Math.max(1, width * w);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(points[from] * w, points[from + 1] * h);
  if (points.length === 2) ctx.lineTo(points[0] * w + 0.01, points[1] * h);
  for (let i = from + 2; i < points.length; i += 2) {
    ctx.lineTo(points[i] * w, points[i + 1] * h);
  }
  ctx.stroke();
  ctx.globalCompositeOperation = "source-over";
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

  const size = useRef({ w: 0, h: 0 });

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;

    const { width, height } = box.getBoundingClientRect();
    if (width < 1 || height < 1) return;
    size.current = { w: width, h: height };

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.floor(width * dpr);
    const h = Math.floor(height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    for (const stroke of strokes.get(page.id) ?? []) {
      drawStroke(ctx, stroke, 0, width, height);
    }
  }, [page.id, strokes]);

  const extend = (stroke: Stroke) => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const from = Math.max(0, stroke.points.length - 4);
    drawStroke(ctx, stroke, from, size.current.w, size.current.h);
  };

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
    extend(stroke);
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
    extend(stroke);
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
