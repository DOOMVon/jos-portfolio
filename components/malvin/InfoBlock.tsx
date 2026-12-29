"use client";

import { useCallback, useEffect, useRef } from "react";
import { BuildBehaviour } from "@/lib/glyph/behaviours/build";
import type { CardBehaviour, CardFace, Spot } from "@/lib/glyph/behaviours/card";
import { PileBehaviour } from "@/lib/glyph/behaviours/pile";
import { ProseBehaviour } from "@/lib/glyph/behaviours/prose";
import { GlyphSurface } from "@/lib/glyph/surface";
import { NAMES, STORY, type Block } from "@/lib/malvin/content";
import { useScramble } from "@/lib/scramble";
import { paper } from "@/lib/theme";

interface Printed {
  node: HTMLSpanElement;
  text: string;
  start: () => void;
}

const ACTS: Record<Block["id"], () => CardBehaviour> = {
  who: () => new ProseBehaviour(STORY),
  what: () => new BuildBehaviour(),
  tech: () => new PileBehaviour(NAMES),
};

function Line({
  text,
  className,
  register,
}: {
  text: string;
  className: string;
  register: (line: Printed) => () => void;
}) {
  const { ref, start } = useScramble(text);
  useEffect(() => {
    const node = ref.current as HTMLSpanElement | null;
    if (node) return register({ node, text, start });
  }, [ref, text, start, register]);
  return (
    <span className={className} ref={ref} data-text={text}>
      {text}
    </span>
  );
}

/** The centre of every letter of a line, relative to (left, top). */
function spots(node: HTMLElement, text: string, left: number, top: number): Spot[] {
  // A decode may be running. Its noise has other widths.
  if (node.textContent !== text) node.textContent = text;
  const letters = node.firstChild;
  if (!letters) return [];
  const size = parseFloat(getComputedStyle(node).fontSize);
  const range = document.createRange();
  return [...text].map((char, i) => {
    range.setStart(letters, i);
    range.setEnd(letters, i + 1);
    const box = range.getBoundingClientRect();
    return {
      char,
      x: box.left + box.width / 2 - left,
      y: box.top + box.height / 2 - top,
      size,
    };
  });
}

const printedLetters = (line: Spot[]) => line.filter(({ char }) => char !== " ");

/** Where a card's title is printed, in the window. */
export const printedTitle = (card: HTMLElement): Spot[] =>
  Array.from(card.querySelectorAll<HTMLSpanElement>(".card__title-line")).flatMap(
    (node) => printedLetters(spots(node, node.dataset.text ?? "", 0, 0))
  );

export interface Opening {
  block: Block;
  card: HTMLElement;
  /** The title's letters in the window, where the popup picks them up. */
  title: Spot[];
}

export function InfoBlock({
  block,
  onOpen,
  reducedMotion,
  hidden,
  play,
  demo,
  onPeek,
}: {
  block: Block;
  onOpen: (opening: Opening) => void;
  reducedMotion: boolean;
  hidden: boolean;
  play: boolean;
  /** Acts out on its own, for screens without a pointer. */
  demo: boolean;
  onPeek: (id: Block["id"] | null) => void;
}) {
  const rootRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const indexRef = useRef<HTMLSpanElement>(null);
  const footRef = useRef<HTMLSpanElement>(null);
  const surfaceRef = useRef<GlyphSurface | null>(null);
  const actRef = useRef<CardBehaviour | null>(null);
  const linesRef = useRef<Printed[]>([]);
  /** Set while its popup closes, so the card rests until someone turns to it again. */
  const backRef = useRef(false);

  const register = useCallback((line: Printed) => {
    linesRef.current.push(line);
    return () => {
      linesRef.current = linesRef.current.filter((other) => other !== line);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const root = rootRef.current;
    if (reducedMotion || !canvas || !root) return;

    const surface = new GlyphSurface(canvas, { capacity: 1, color: paper() });
    const act = ACTS[block.id]();
    act.onHome = () => {
      root.dataset.live = "false";
    };
    surface.mount();
    surface.setBehaviour(act);
    surfaceRef.current = surface;
    actRef.current = act;
    return () => {
      act.reset();
      surface.destroy();
      surfaceRef.current = null;
      actRef.current = null;
    };
  }, [reducedMotion, block.id]);

  useEffect(() => {
    if (play) for (const { start } of linesRef.current) start();
  }, [play]);

  const read = useCallback((): CardFace | null => {
    const canvas = canvasRef.current;
    const index = indexRef.current;
    const foot = footRef.current;
    if (!canvas || !index || !foot) return null;
    const base = canvas.getBoundingClientRect();
    const top = index.getBoundingClientRect();
    const low = foot.getBoundingClientRect();
    const size = parseFloat(getComputedStyle(index).fontSize);
    const x = top.left - base.left;
    const y = top.bottom - base.top + size * 0.9;
    const lines = linesRef.current.map((line) =>
      spots(line.node, line.text, base.left, base.top)
    );
    const names = block.labelLines.length;
    return {
      title: lines
        .slice(0, names)
        .flatMap((line, i) => (i ? [{ ...line[0], char: " " }, ...line] : line)),
      lines: lines.slice(names).map(printedLetters),
      label: {
        x: top.right - base.left + size * 0.7,
        y: (top.top + top.bottom) / 2 - base.top,
      },
      size,
      area: {
        x,
        y,
        w: base.width - x * 2,
        h: low.top - base.top - size * 0.8 - y,
      },
    };
  }, [block.labelLines.length]);

  const enter = useCallback(() => {
    const act = actRef.current;
    const root = rootRef.current;
    if (!act || !root) return;
    if (act.away) act.stay();
    else {
      const face = read();
      if (!face) return;
      act.enter(face);
    }
    root.dataset.live = "true";
    surfaceRef.current?.run();
  }, [read]);

  const leave = useCallback(() => {
    surfaceRef.current?.pointer(-9999, -9999, false);
    actRef.current?.leave();
    surfaceRef.current?.run();
  }, []);

  const attend = useCallback(() => {
    if (backRef.current) return;
    enter();
    onPeek(block.id);
  }, [enter, onPeek, block.id]);

  const turnAway = useCallback(() => {
    // The popup takes the pointer and the focus from the card. That is not turning away.
    if (rootRef.current?.dataset.hidden === "true") return;
    backRef.current = false;
    leave();
    onPeek(null);
  }, [leave, onPeek]);

  useEffect(() => {
    if (!demo) return;
    enter();
    return leave;
  }, [demo, enter, leave]);

  const move = useCallback(
    (event: React.PointerEvent) => {
      const surface = surfaceRef.current;
      const act = actRef.current;
      if (event.pointerType === "touch" || !surface || !act) return;
      if (backRef.current) {
        if (!event.movementX && !event.movementY) return;
        backRef.current = false;
      }
      // React misses the enter when the first movement on the page lands on a card.
      if (!act.away) attend();
      if (!act.away) return;
      const box = surface.canvas.getBoundingClientRect();
      surface.pointer(event.clientX - box.left, event.clientY - box.top, true);
      act.wake();
      surface.run();
    },
    [attend]
  );

  const activate = useCallback(() => {
    const card = rootRef.current;
    const canvas = canvasRef.current;
    if (!card || !canvas) return;
    const act = actRef.current;
    const letters = act?.away ? act.title() : (read()?.title ?? []);
    const { left, top } = canvas.getBoundingClientRect();
    onOpen({
      block,
      card,
      title: printedLetters(letters).map((spot) => ({
        ...spot,
        x: spot.x + left,
        y: spot.y + top,
      })),
    });
    act?.reset();
    // The pointer may leave while the popup is open, and then nothing would give the photo back.
    onPeek(null);
    backRef.current = true;
  }, [block, onOpen, onPeek, read]);

  return (
    <button
      ref={rootRef}
      type="button"
      className="block block--info card"
      data-hidden={hidden}
      aria-label={`Open ${block.title}: ${block.preview.join(", ")}`}
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch") attend();
      }}
      onPointerMove={move}
      onPointerLeave={(event) => {
        if (event.pointerType !== "touch") turnAway();
      }}
      onFocus={(event) => {
        if (event.currentTarget.matches(":focus-visible")) attend();
      }}
      onBlur={turnAway}
      onClick={activate}
    >
      <canvas ref={canvasRef} className="block__canvas" aria-hidden="true" />

      <span ref={indexRef} className="card__index" aria-hidden="true">
        {block.number}
      </span>

      <span className="card__title">
        {block.labelLines.map((line) => (
          <Line
            key={line}
            className="card__title-line"
            text={line}
            register={register}
          />
        ))}
        <span className="card__rule" aria-hidden="true" />
        {block.preview.map((line) => (
          <Line key={line} className="card__preview" text={line} register={register} />
        ))}
      </span>

      <span ref={footRef} className="card__foot">
        VIEW
        <span className="card__arrow" aria-hidden="true">
          &#8599;
        </span>
      </span>
    </button>
  );
}
