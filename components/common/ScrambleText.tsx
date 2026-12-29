"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useScramble } from "@/lib/scramble";

export function ScrambleText({
  as: Tag = "span",
  text,
  className,
  id,
  play = false,
}: {
  as?: "h2" | "h3" | "p" | "span";
  text: string;
  className?: string;
  id?: string;
  /** Decodes once when this turns true. */
  play?: boolean;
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

  useEffect(() => {
    if (play) start();
  }, [play, start]);

  const enter = useCallback(
    (event: React.PointerEvent) => {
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
