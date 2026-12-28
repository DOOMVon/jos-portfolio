"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { createLoop } from "@/lib/glyph/ticker";
import { useScramble } from "@/lib/scramble";

export interface HoldTipHandle {
  /** Trail this point. */
  follow: (x: number, y: number) => void;
  /** Go back to resting under the quote. */
  home: () => void;
}

interface Props extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  text: string;
  shown: boolean;
  /** The quote it rests under when there is no cursor to follow. */
  anchor: React.RefObject<HTMLElement | null>;
}

const OFFSET = { x: 22, y: 26 };
const EDGE = 12;

/**
 * The floating instruction.
 *
 * It rides beside the cursor, which is where a visitor is already looking, and rests
 * under the quote on touch screens. It is also the keyboard control for the same
 * gesture, so there is one instruction on the page and it is a real button.
 */
export const HoldTip = forwardRef<HoldTipHandle, Props>(function HoldTip(
  { text, shown, anchor, ...rest },
  handle,
) {
  const tip = useRef<HTMLButtonElement>(null);
  const { ref: label, start } = useScramble(text);
  const api = useRef<HoldTipHandle>({ follow: () => {}, home: () => {} });

  useImperativeHandle(handle, () => ({
    follow: (x, y) => api.current.follow(x, y),
    home: () => api.current.home(),
  }));

  useEffect(() => {
    if (shown) start();
  }, [shown, start]);

  useEffect(() => {
    const el = tip.current;
    const parent = el?.offsetParent as HTMLElement | null;
    if (!el || !parent) return;

    let x = 0;
    let y = 0;
    let vx = 0;
    let vy = 0;
    let tx = 0;
    let ty = 0;
    let resting = true;

    const place = () => {
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    };

    const rest = () => {
      const lines = Array.from(
        anchor.current?.querySelectorAll<HTMLElement>(".hero__line") ?? [],
      ).filter((line) => line.offsetHeight > 0);
      const last = lines[lines.length - 1];
      if (!last) return;
      const box = parent.getBoundingClientRect();
      const line = last.getBoundingClientRect();
      tx = line.left - box.left;
      ty = line.bottom - box.top + 28;
    };

    const loop = createLoop((_now, dt) => {
      vx += ((tx - x) * 170 - vx * 22) * dt;
      vy += ((ty - y) * 170 - vy * 22) * dt;
      x += vx * dt;
      y += vy * dt;
      if (
        Math.abs(tx - x) + Math.abs(ty - y) + Math.abs(vx) + Math.abs(vy) <
        0.3
      ) {
        x = tx;
        y = ty;
        loop.sleep();
      }
      place();
    });

    api.current = {
      follow: (px, py) => {
        const box = parent.getBoundingClientRect();
        // Flip to the other side of the cursor rather than leave the window.
        const right = px + OFFSET.x + el.offsetWidth + EDGE < window.innerWidth;
        const below =
          py + OFFSET.y + el.offsetHeight + EDGE < window.innerHeight;
        const left = right ? px + OFFSET.x : px - OFFSET.x - el.offsetWidth;
        // Narrow windows have room on neither side.
        const max = window.innerWidth - el.offsetWidth - EDGE;
        tx = Math.max(EDGE, Math.min(max, left)) - box.left;
        ty =
          (below ? py + OFFSET.y : py - OFFSET.y - el.offsetHeight) - box.top;
        resting = false;
        loop.wake();
      },
      home: () => {
        resting = true;
        rest();
        loop.wake();
      },
    };

    const settle = () => {
      if (!resting) return;
      rest();
      x = tx;
      y = ty;
      place();
    };
    settle();
    document.fonts.ready.then(settle);
    window.addEventListener("resize", settle);
    return () => {
      window.removeEventListener("resize", settle);
      loop.sleep();
    };
  }, [anchor]);

  return (
    <button
      ref={tip}
      type="button"
      className="tip"
      data-shown={shown}
      {...rest}
    >
      <span className="tip__body">
        <span ref={label as React.RefObject<HTMLSpanElement>}>{text}</span>
      </span>
    </button>
  );
});
