"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { useGlyph } from "@/components/glyph/GlyphContext";
import { Portrait, type Box } from "@/lib/glyph/portrait";
import { useReducedMotion } from "@/lib/media";
import face from "@/public/face.webp";

export interface PortraitHandle {
  /** Draws the face with these words, or gives the photo back. */
  peek: (words: string | null) => void;
  /** Brings the fully laid out cards into view. */
  settle: () => void;
}

interface Props {
  section: React.RefObject<HTMLElement | null>;
  stage: React.RefObject<HTMLElement | null>;
  card: React.RefObject<HTMLElement | null>;
  /** The wide version, where the face fills the window and then shrinks into its card. */
  scene: boolean;
  words: string;
  onArrive: () => void;
  onSettle: () => void;
}

const RATIO = 3 / 4;
/** Shares of the pinned scroll. */
const RISE = { from: 0.05, to: 0.32 };
const SHRINK = { from: 0.28, to: 0.7 };
const PHOTO = 0.76;
/** Milliseconds a face in the narrow layout waits before it becomes the photo. */
const REST = 4200;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
const mix = (a: Box, b: Box, t: number): Box => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  w: a.w + (b.w - a.w) * t,
  h: a.h + (b.h - a.h) * t,
});

/** The box a 3:4 picture takes when it covers a card. */
function cover(card: Box): Box {
  const w = Math.max(card.w, card.h * RATIO);
  const h = w / RATIO;
  return { x: card.x + (card.w - w) / 2, y: card.y + (card.h - h) / 2, w, h };
}

export const PortraitCanvas = forwardRef<PortraitHandle, Props>(function PortraitCanvas(
  { section, stage, card, scene, words, onArrive, onSettle },
  handle
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const api = useRef<PortraitHandle>({ peek: () => {}, settle: () => {} });
  const { introDone, horizon } = useGlyph();
  const reducedMotion = useReducedMotion();

  useImperativeHandle(handle, () => ({
    peek: (text) => api.current.peek(text),
    settle: () => api.current.settle(),
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    const root = section.current;
    const pinned = stage.current;
    const holder = card.current;
    if (reducedMotion || !introDone || !canvas || !root || !pinned || !holder) {
      return;
    }

    const portrait = new Portrait(canvas);
    let ready = false;
    let gone = false;
    let top = 0;
    let travel = 1;
    let w = 0;
    let h = 0;
    let slot: Box = { x: 0, y: 0, w: 1, h: 1 };
    let seeded = false;
    let arrived = false;
    let settled = false;
    let photo = false;
    let peeking: string | null = null;
    let rest = 0;
    let last = "";

    const measure = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      const outer = root.getBoundingClientRect();
      const inner = pinned.getBoundingClientRect();
      const box = holder.getBoundingClientRect();
      top = outer.top + window.scrollY;
      travel = Math.max(1, outer.height - h);
      slot = {
        x: box.left,
        y: box.top - (scene ? inner.top : outer.top),
        w: box.width,
        h: box.height,
      };
      const head = pinned.querySelector<HTMLElement>(".malvin__head");
      if (scene && ready && head) {
        // Halfway between the header and the lower edge of the window.
        const drop = (h - head.offsetTop - head.offsetHeight) / 2;
        pinned.style.setProperty("--drop", `${Math.max(0, Math.round(drop))}px`);
      }
      last = "";
    };

    const showPhoto = (on: boolean) => {
      photo = on;
      pinned.style.setProperty("--photo", on ? "1" : "0");
    };

    const update = () => {
      if (!ready) return;
      const y = window.scrollY;
      // Scrolling can carry a card away without the pointer ever leaving it.
      if (scene && y < top + travel * PHOTO) peeking = null;
      const key = `${y}|${peeking}|${photo}`;
      if (key === last) return;
      last = key;

      const into = y - top;
      const away = into < -h || into > travel + h;
      // Pinned: it stands still while the section scrolls past.
      const pinTop = scene ? Math.max(0, -into) - Math.max(0, into - travel) : -into;
      const held: Box = { ...slot, y: slot.y + pinTop };

      const formed = scene
        ? clamp01((into + h) / (h * 0.96))
        : clamp01((h * 1.05 - held.y) / (h * 0.7));

      if (formed > 0 && !seeded) {
        seeded = true;
        const land = y < h ? horizon.current : null;
        portrait.scatterStarts(land?.harvest() ?? null);
      } else if (formed === 0) {
        seeded = false;
      }
      horizon.current?.release((formed - 0.06) / 0.52);

      const q = scene ? clamp01(into / travel) : 1;
      const shrink = smooth((q - SHRINK.from) / (SHRINK.to - SHRINK.from));
      if (scene) {
        const rise = smooth((q - RISE.from) / (RISE.to - RISE.from));
        pinned.style.setProperty("--rise", rise.toFixed(3));
        const form = clamp01((q - 0.3) / 0.4);
        pinned.style.setProperty("--form", form.toFixed(3));
        pinned.dataset.wiping = String(form < 1);
        showPhoto(q >= PHOTO && peeking === null);
      }

      const tall = h * 0.92;
      const wide = tall * RATIO;
      const alone: Box = {
        x: w * 0.645 - wide / 2,
        y: pinTop + h - tall,
        w: wide,
        h: tall,
      };
      const fitted = cover(held);
      const view: Box = { x: 0, y: pinTop, w, h };
      const small = scene ? q >= PHOTO : true;
      portrait.fit(small ? held.w : wide);
      portrait.write(peeking ?? words);
      portrait.place({
        frame: scene ? mix(alone, fitted, shrink) : fitted,
        card: scene ? (shrink > 0 ? mix(view, held, shrink) : null) : held,
        melt: scene ? 1 - shrink : 0,
        formed,
        land: -y,
        shown: away || photo ? 0 : 1,
      });

      if (!arrived && formed > 0.9) {
        arrived = true;
        pinned.dataset.arrived = "true";
        onArrive();
        if (!scene) rest = window.setTimeout(() => relax(), REST);
      }
      if (!settled && (scene ? q > 0.5 : formed > 0.9)) {
        settled = true;
        onSettle();
      }
    };

    const relax = () => {
      if (peeking !== null) return;
      showPhoto(true);
      update();
    };

    api.current = {
      peek: (text) => {
        if (!scene && !photo && peeking === null) return;
        peeking = text;
        if (!scene) showPhoto(text === null);
        update();
      },
      settle: () => {
        if (scene && window.scrollY < top + travel * 0.86) {
          window.scrollTo({ top: top + travel * 0.9 });
        }
      },
    };

    const onMove = (event: PointerEvent) => {
      const { clientX, clientY, timeStamp } = event;
      if (!photo) portrait.hand(clientX, clientY, timeStamp);
      else if (event.pointerType !== "touch" && root.contains(event.target as Node)) {
        portrait.look(clientX, clientY);
      } else onLeave();
    };
    const onLeave = () => portrait.look(-1, -1);
    const onDown = (event: PointerEvent) => {
      if (!scene) {
        if (!holder.contains(event.target as Node)) return;
        window.clearTimeout(rest);
        rest = window.setTimeout(relax, REST);
        if (photo) {
          showPhoto(false);
          update();
          return;
        }
      }
      if (!photo && !(event.target as Element).closest("button, a")) {
        portrait.burst(event.clientX, event.clientY);
      }
    };

    const refresh = () => {
      portrait.resize();
      measure();
      update();
    };

    portrait.load(face.src).then(
      () => {
        if (gone) return;
        ready = true;
        if (scene) pinned.dataset.arrived = "false";
        showPhoto(false);
        refresh();
      },
      () => showPhoto(true)
    );

    const observer = new ResizeObserver(refresh);
    observer.observe(root);
    window.addEventListener("resize", refresh);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("pointermove", onMove, { passive: true });
    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointerleave", onLeave);
    return () => {
      gone = true;
      window.clearTimeout(rest);
      observer.disconnect();
      window.removeEventListener("resize", refresh);
      window.removeEventListener("scroll", update);
      window.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointerleave", onLeave);
      horizon.current?.release(0);
      portrait.destroy();
      api.current = { peek: () => {}, settle: () => {} };
      for (const name of ["--photo", "--form", "--rise", "--drop"]) {
        pinned.style.removeProperty(name);
      }
      delete pinned.dataset.arrived;
      delete pinned.dataset.wiping;
    };
  }, [
    section,
    stage,
    card,
    scene,
    words,
    onArrive,
    onSettle,
    introDone,
    horizon,
    reducedMotion,
  ]);

  return <canvas ref={canvasRef} className="malvin__face" aria-hidden="true" />;
});
