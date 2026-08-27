"use client";

import { useCallback, useEffect, useRef } from "react";
import { WaveBehaviour, type LabelPaint } from "@/lib/glyph/behaviours/wave";
import { GlyphSurface } from "@/lib/glyph/surface";
import { useScramble } from "@/lib/scramble";
import type { Block } from "@/lib/malvin/content";

/**
 * One information block.
 *
 * The label is real DOM text in the dark ink. The canvas sits above it and
 * draws the wave, plus a light repaint of the same label clipped to the
 * disturbed region, so the word inverts under the wave instead of being
 * covered by it.
 */
export function InfoBlock({
  block,
  onOpen,
  reducedMotion,
}: {
  block: Block;
  onOpen: (rect: DOMRect) => void;
  reducedMotion: boolean;
}) {
  const rootRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const surfaceRef = useRef<GlyphSurface | null>(null);
  const waveRef = useRef<WaveBehaviour | null>(null);

  const { ref: scrambleRef, start: scrambleLabel } = useScramble(block.label);
  const { ref: hintRef, start: scrambleHint } = useScramble(block.hint);

  useEffect(() => {
    if (reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Light ink. The wave floods the block to the page's dark background, so
    // the characters riding it are light-on-dark: literally the landing
    // page's material, not a recoloured imitation of it.
    const bg =
      getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() ||
      "#181818";
    const fg =
      getComputedStyle(document.documentElement).getPropertyValue("--fg").trim() ||
      "#f5f5f0";

    const surface = new GlyphSurface(canvas, { capacity: 1800, color: fg });
    const wave = new WaveBehaviour();
    wave.bodyColor = bg;

    wave.labelSource = (): LabelPaint | null => {
      const el = labelRef.current;
      const c = canvasRef.current;
      if (!el || !c) return null;

      const cs = getComputedStyle(el);
      const size = parseFloat(cs.fontSize);
      const rect = el.getBoundingClientRect();
      const base = c.getBoundingClientRect();

      // Approximate the baseline from the font's content box, which is what
      // the browser lays the glyphs into.
      const baseline = rect.top - base.top + rect.height / 2 + size * 0.36;

      return {
        // Read the live text, not the original string: the label is
        // scrambling on hover, and painting the resolved word over scrambled
        // DOM would show two different labels at once.
        text: el.textContent ?? block.label,
        font: `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}`,
        x: rect.left - base.left,
        baseline,
        letterSpacing: cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing,
        color: fg,
      };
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
  }, [block.label, reducedMotion]);

  const enter = useCallback(() => {
    scrambleLabel();
    scrambleHint();
    const s = surfaceRef.current;
    const w = waveRef.current;
    if (!s || !w) return;
    w.enter();
    s.run();
  }, [scrambleHint, scrambleLabel]);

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
      className="block block--info"
      aria-label={`Open ${block.title}`}
      onPointerEnter={(e) => {
        if (e.pointerType !== "touch") enter();
      }}
      onPointerMove={move}
      onPointerLeave={(e) => {
        if (e.pointerType !== "touch") leave();
      }}
      onClick={activate}
    >
      <canvas ref={canvasRef} className="block__canvas" aria-hidden="true" />

      <span className="block__label">
        <span ref={(node) => {
          labelRef.current = node;
          scrambleRef.current = node;
        }}>
          {block.label}
        </span>
      </span>

      <span className="block__foot">
        <span ref={hintRef as React.RefObject<HTMLSpanElement>} className="block__hint">
          {block.hint}
        </span>
        <span className="block__view" aria-hidden="true">
          VIEW
        </span>
      </span>
    </button>
  );
}
