"use client";

import { useCallback, useEffect, useRef } from "react";
import { WaveBehaviour, type LabelPaint } from "@/lib/glyph/behaviours/wave";
import { GlyphSurface } from "@/lib/glyph/surface";
import { useScramble } from "@/lib/scramble";
import type { Block } from "@/lib/malvin/content";
import { ink, paper } from "@/lib/theme";

function Line({
  text,
  className,
  register,
}: {
  text: string;
  className: string;
  register: (node: HTMLSpanElement | null, start: () => void) => void;
}) {
  const { ref, start } = useScramble(text);
  return (
    <span
      className={className}
      ref={(node) => {
        ref.current = node;
        register(node, start);
      }}
    >
      {text}
    </span>
  );
}

export function InfoBlock({
  block,
  onOpen,
  reducedMotion,
  hidden,
  play,
  onPeek,
}: {
  block: Block;
  onOpen: (rect: DOMRect) => void;
  reducedMotion: boolean;
  hidden: boolean;
  play: boolean;
  onPeek: (id: Block["id"] | null) => void;
}) {
  const rootRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const surfaceRef = useRef<GlyphSurface | null>(null);
  const waveRef = useRef<WaveBehaviour | null>(null);

  const linesRef = useRef<Array<{ node: HTMLSpanElement; start: () => void }>>([]);
  const register = useCallback(
    (node: HTMLSpanElement | null, start: () => void) => {
      linesRef.current = linesRef.current.filter((l) => l.node.isConnected);
      if (node && !linesRef.current.some((l) => l.node === node)) {
        linesRef.current.push({ node, start });
      }
    },
    []
  );

  const typeRef = useRef(new Map<Element, Pick<LabelPaint, "font" | "letterSpacing" | "size">>());

  const { ref: hintRef, start: scrambleHint } = useScramble("VIEW");

  useEffect(() => {
    if (reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const fg = paper();
    const surface = new GlyphSurface(canvas, { capacity: 1400, color: fg });
    const wave = new WaveBehaviour();
    wave.bodyColor = ink();

    wave.labelSource = (): LabelPaint[] | null => {
      const c = canvasRef.current;
      if (!c) return null;
      const base = c.getBoundingClientRect();
      const out: LabelPaint[] = [];

      for (const { node } of linesRef.current) {
        if (!node.isConnected) continue;
        let type = typeRef.current.get(node);
        if (!type) {
          const cs = getComputedStyle(node);
          type = {
            font: `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`,
            letterSpacing: cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing,
            size: parseFloat(cs.fontSize),
          };
          typeRef.current.set(node, type);
        }
        const rect = node.getBoundingClientRect();
        if (rect.width < 1) continue;

        out.push({
          text: node.textContent ?? "",
          x: rect.left - base.left,
          baseline: rect.top - base.top + rect.height / 2 + type.size * 0.355,
          width: rect.width,
          color: fg,
          ...type,
        });
      }
      return out;
    };

    surface.mount();
    surface.setBehaviour(wave);
    surfaceRef.current = surface;
    waveRef.current = wave;

    return () => {
      surface.destroy();
      surfaceRef.current = null;
      waveRef.current = null;
    };
  }, [reducedMotion]);

  useEffect(() => {
    if (play) for (const { start } of linesRef.current) start();
  }, [play]);

  const enter = useCallback(() => {
    typeRef.current.clear();
    for (const { start } of linesRef.current) start();
    scrambleHint();
    const s = surfaceRef.current;
    const w = waveRef.current;
    if (!s || !w) return;
    w.enter();
    s.run();
  }, [scrambleHint]);

  const leave = useCallback(() => {
    waveRef.current?.leave();
    surfaceRef.current?.pointer(-9999, -9999, false);
  }, []);

  const move = useCallback((event: React.PointerEvent) => {
    const s = surfaceRef.current;
    const canvas = canvasRef.current;
    if (!s || !canvas) return;
    const r = canvas.getBoundingClientRect();
    s.pointer(event.clientX - r.left, event.clientY - r.top, true);
  }, []);

  const activate = useCallback(() => {
    const el = rootRef.current;
    if (el) onOpen(el.getBoundingClientRect());
  }, [onOpen]);

  return (
    <button
      ref={rootRef}
      type="button"
      className="block block--info card"
      data-hidden={hidden}
      aria-label={`Open ${block.title}: ${block.preview.join(", ")}`}
      onPointerEnter={(e) => {
        if (e.pointerType === "touch") return;
        enter();
        onPeek(block.id);
      }}
      onPointerMove={move}
      onPointerLeave={(e) => {
        if (e.pointerType === "touch") return;
        leave();
        onPeek(null);
      }}
      onFocus={(e) => {
        if (e.currentTarget.matches(":focus-visible")) onPeek(block.id);
      }}
      onBlur={() => onPeek(null)}
      onClick={activate}
    >
      <canvas ref={canvasRef} className="block__canvas" aria-hidden="true" />

      <span className="card__index" aria-hidden="true">
        {block.number}
      </span>

      <span className="card__title">
        {block.labelLines.map((line, i) => (
          <Line key={i} className="card__title-line" text={line} register={register} />
        ))}
        <span className="card__rule" aria-hidden="true" />
        {block.preview.map((line) => (
          <Line key={line} className="card__preview" text={line} register={register} />
        ))}
      </span>

      <span className="card__foot">
        <span ref={hintRef as React.RefObject<HTMLSpanElement>}>VIEW</span>
        <span className="card__arrow" aria-hidden="true">&#8599;</span>
      </span>
    </button>
  );
}
