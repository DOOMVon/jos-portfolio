"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useScramble } from "@/lib/scramble";

/**
 * Scramble-on-hover for a single line of display text.
 *
 * Shared by the About heading, the Works title and the Works counter.
 *
 * Wraps the same `useScramble` the navigation uses, so the decode behaviour,
 * timing and character set are shared rather than reimplemented -- one
 * interaction language across the page.
 *
 * Two details the navigation does not need:
 *
 * The nav is set in the monospaced face, where every replacement has the same
 * advance width. These lines are proportional, so a scramble would otherwise
 * change the element's width mid-animation. The resolved width is measured
 * once and pinned as a floor on an inner inline-block, which holds the box
 * steady while the characters churn inside it.
 *
 * The inner span is also what keeps the layout identical: putting
 * inline-block on the heading itself would pull all three lines onto one row.
 */
export function ScrambleText({
  as: Tag = "span",
  text,
  className,
  id,
}: {
  as?: "h2" | "p" | "span";
  text: string;
  className?: string;
  id?: string;
}) {
  const { ref, start } = useScramble(text);
  const innerRef = useRef<HTMLSpanElement | null>(null);
  const [minWidth, setMinWidth] = useState<number | undefined>(undefined);

  useEffect(() => {
    const el = innerRef.current;
    if (!el) return;

    const measure = () => {
      // Measure the resolved text, never a scrambled frame.
      if (el.textContent === text) {
        setMinWidth(el.getBoundingClientRect().width);
      }
    };
    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text]);

  const enter = useCallback(
    (event: React.PointerEvent) => {
      // No hover on touch: a tap-to-scramble would fight scrolling and read
      // as a mis-tap, so touch leaves the text alone.
      if (event.pointerType === "touch") return;
      start();
    },
    [start]
  );

  return (
    <Tag id={id} className={className}>
      <span
        ref={(node) => {
          innerRef.current = node;
          ref.current = node;
        }}
        onPointerEnter={enter}
        style={{ display: "inline-block", minWidth, whiteSpace: "pre" }}
      >
        {text}
      </span>
    </Tag>
  );
}
