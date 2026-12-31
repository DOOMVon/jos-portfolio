"use client";

import Image from "next/image";
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { PRINT } from "@/lib/glyph/config";
import { isReady, Print } from "@/lib/glyph/print";
import { createLoop } from "@/lib/glyph/ticker";
import { ACTIVITIES } from "@/lib/works/content";

export interface PreviewHandle {
  show: (index: number, x: number, y: number, list: HTMLElement) => void;
  hide: () => void;
}

/** Pixels between the photo and what is around it. */
const APART = 28;

/** The free space between the names and the next column. */
function gapIn(list: HTMLElement): { left: number; right: number } {
  const range = document.createRange();
  let left = 0;
  list.querySelectorAll(".act__title").forEach((title) => {
    range.selectNodeContents(title);
    left = Math.max(left, range.getBoundingClientRect().right);
  });
  const next = list.querySelector(".act__role");
  return { left, right: next?.getBoundingClientRect().left ?? Infinity };
}

/** The photo of the activity under the pointer, printed beside it. */
export function ActivityPreview({
  reducedMotion,
  ref,
}: {
  reducedMotion: boolean;
  ref: Ref<PreviewHandle>;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imagesRef = useRef<Array<HTMLImageElement | null>>([]);
  const handleRef = useRef<PreviewHandle | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    const print = reducedMotion ? null : new Print(canvas);
    let shown = -1;
    let x = 0;
    let y = 0;
    let toX = 0;
    let toY = 0;
    let gap = { left: 0, right: 0 };

    const reveal = (index: number) => {
      box.dataset.printing = "false";
      imagesRef.current.forEach((image, i) => {
        if (image) image.dataset.on = String(i === index);
      });
    };
    const place = () => {
      box.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    };
    const follow = createLoop((_now, dt) => {
      const ease = 1 - Math.exp(-dt * 13);
      x += (toX - x) * ease;
      y += (toY - y) * ease;
      if (Math.abs(toX - x) + Math.abs(toY - y) < 0.3) {
        x = toX;
        y = toY;
        follow.sleep();
      }
      place();
    });

    const change = (index: number) => {
      const from = shown < 0 ? null : imagesRef.current[shown];
      const to = imagesRef.current[index];
      shown = index;
      box.dataset.on = "true";
      if (!print || !to || !isReady(to) || (from && !isReady(from))) {
        print?.clear();
        reveal(index);
        return;
      }
      const cut = print.busy;
      print.resize(box.clientWidth, box.clientHeight);
      print.pair(from, to);
      box.dataset.printing = "true";
      // Passing quickly over several rows, the letters go straight on to the next.
      print.play(from && !cut ? 0 : PRINT.leaves, 1, from ? 620 : 480, () =>
        reveal(index)
      );
    };

    handleRef.current = {
      show: (index, px, py, list) => {
        const w = box.offsetWidth;
        const h = box.offsetHeight;
        if (shown < 0) gap = gapIn(list);
        const widest = document.documentElement.clientWidth - w - APART;
        toX = Math.min(px + APART, gap.right - w - APART / 2, widest);
        toX = Math.max(toX, Math.min(gap.left + APART, widest));
        toY = Math.max(APART, Math.min(window.innerHeight - h - APART, py - h / 2));
        if (shown < 0 || reducedMotion) {
          x = toX;
          y = toY;
          place();
        } else follow.wake();
        if (index !== shown) change(index);
      },
      hide: () => {
        if (shown < 0) return;
        const image = imagesRef.current[shown];
        shown = -1;
        follow.sleep();
        box.dataset.on = "false";
        if (!print || !image || !isReady(image)) return;
        print.resize(box.clientWidth, box.clientHeight);
        print.pair(null, image);
        box.dataset.printing = "true";
        print.play(PRINT.lands, PRINT.leaves, 300, () => undefined);
      },
    };
    const away = () => handleRef.current?.hide();
    window.addEventListener("scroll", away, { passive: true });
    return () => {
      window.removeEventListener("scroll", away);
      handleRef.current = null;
      follow.sleep();
      print?.clear();
    };
  }, [reducedMotion]);

  useImperativeHandle(ref, () => ({
    show: (...at) => handleRef.current?.show(...at),
    hide: () => handleRef.current?.hide(),
  }));

  return (
    <div className="preview" ref={boxRef} data-on="false" aria-hidden="true">
      <div className="preview__frame">
        {ACTIVITIES.map((activity, i) => (
          <Image
            key={activity.id}
            ref={(node) => {
              imagesRef.current[i] = node;
            }}
            src={activity.image}
            alt=""
            sizes="320px"
            data-keepsake={activity.id}
            loading="eager"
          />
        ))}
      </div>
      <canvas ref={canvasRef} className="preview__print" />
    </div>
  );
}
