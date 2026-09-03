"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useScramble } from "@/lib/scramble";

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
