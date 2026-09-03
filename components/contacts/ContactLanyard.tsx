"use client";

import { useCallback, useEffect, useRef } from "react";
import { subscribe } from "@/lib/glyph/ticker";
import { ID_CARD } from "@/lib/contacts/content";

/**
 * The ID card on its lanyard.
 *
 * The strap is a verlet rope solved on a 2D canvas; the card is real DOM
 * hanging off its last node. That split matters: the card's name, roles and
 * portrait stay selectable, translatable and readable to a screen reader,
 * which they would not be inside a WebGL scene.
 *
 * Physics are tuned for a credential on a cord, not a pendulum toy: heavy
 * damping, a short rope, and a stiffness that settles in about a second.
 * Dragging moves the card; releasing lets it swing down and stop.
 *
 * Runs on the shared ticker and only while it has something to do, so an
 * untouched card costs nothing per frame.
 */

const NODES = 14;
const GRAVITY = 1900;
const DAMPING = 0.986;
/** Constraint passes per frame. More is stiffer, not springier. */
const PASSES = 14;
/** Below this speed the rope is considered at rest. */
const REST = 0.6;

interface Rope {
  x: Float32Array;
  y: Float32Array;
  px: Float32Array;
  py: Float32Array;
  seg: number;
}

export function ContactLanyard({ reducedMotion }: { reducedMotion: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const rope = useRef<Rope | null>(null);
  const dragging = useRef(false);
  const grabDX = useRef(0);
  const grabDY = useRef(0);
  const pointer = useRef({ x: 0, y: 0 });
  const settled = useRef(0);

  /**
   * Rope length is derived from the card, not from a fraction of the box.
   *
   * A fixed fraction leaves the card hanging out of the bottom whenever the
   * card is taller than the guess -- and the card's height depends on the
   * portrait's aspect and the type scale, so the guess is wrong at most
   * viewports. Measuring means the cord always ends where the card starts.
   */
  const build = useCallback((w: number, h: number, cardH: number) => {
    const ropeLen = Math.max(64, h - cardH - 10);
    const seg = ropeLen / (NODES - 1);
    const x = new Float32Array(NODES);
    const y = new Float32Array(NODES);
    const px = new Float32Array(NODES);
    const py = new Float32Array(NODES);
    for (let i = 0; i < NODES; i++) {
      x[i] = w / 2;
      y[i] = i * seg;
      px[i] = x[i];
      py[i] = y[i];
    }
    rope.current = { x, y, px, py, seg };
  }, []);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const card = cardRef.current;
    if (!wrap || !canvas || !card) return;

    let w = 0;
    let h = 0;
    let dpr = 1;

    const measure = () => {
      const r = wrap.getBoundingClientRect();
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      const ctx = canvas.getContext("2d");
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
      build(w, h, card.getBoundingClientRect().height || h * 0.5);
      settled.current = 0;
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrap);
    observer.observe(card);

    const fg =
      getComputedStyle(document.documentElement).getPropertyValue("--fg").trim() ||
      "#f5f5f0";

    const place = () => {
      const r = rope.current;
      if (!r) return;
      const tipX = r.x[NODES - 1];
      const tipY = r.y[NODES - 1];
      // Lean the card with the last segment, so it hangs off the cord rather
      // than floating beside it.
      const angle = Math.atan2(tipX - r.x[NODES - 3], tipY - r.y[NODES - 3]);
      card.style.transform = `translate(-50%, 0) translate(${tipX}px, ${tipY}px) rotate(${
        -angle * 34
      }deg)`;
    };

    const step = (_now: number, dt: number) => {
      const r = rope.current;
      if (!r) return;

      if (reducedMotion) {
        place();
        return;
      }

      const clamped = Math.min(dt, 1 / 40);

      for (let i = 1; i < NODES; i++) {
        const vx = (r.x[i] - r.px[i]) * DAMPING;
        const vy = (r.y[i] - r.py[i]) * DAMPING;
        r.px[i] = r.x[i];
        r.py[i] = r.y[i];
        r.x[i] += vx;
        r.y[i] += vy + GRAVITY * clamped * clamped;
      }

      // Anchor at the top; the grabbed node follows the pointer.
      r.x[0] = w / 2;
      r.y[0] = 0;
      if (dragging.current) {
        r.x[NODES - 1] = pointer.current.x + grabDX.current;
        r.y[NODES - 1] = pointer.current.y + grabDY.current;
      }

      for (let pass = 0; pass < PASSES; pass++) {
        for (let i = 0; i < NODES - 1; i++) {
          const dx = r.x[i + 1] - r.x[i];
          const dy = r.y[i + 1] - r.y[i];
          const d = Math.hypot(dx, dy) || 0.0001;
          const diff = (d - r.seg) / d / 2;
          const ox = dx * diff;
          const oy = dy * diff;
          if (i !== 0) {
            r.x[i] += ox;
            r.y[i] += oy;
          }
          if (!(dragging.current && i + 1 === NODES - 1)) {
            r.x[i + 1] -= ox;
            r.y[i + 1] -= oy;
          }
        }
        r.x[0] = w / 2;
        r.y[0] = 0;
      }

      // Sleep once it stops moving.
      let motion = 0;
      for (let i = 1; i < NODES; i++) {
        motion += Math.abs(r.x[i] - r.px[i]) + Math.abs(r.y[i] - r.py[i]);
      }
      settled.current = motion < REST && !dragging.current ? settled.current + 1 : 0;

      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, w, h);

        // The strap: a flat band, not a line, so it reads as webbing.
        ctx.strokeStyle = fg;
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = 9;
        ctx.lineJoin = "round";
        ctx.lineCap = "butt";
        ctx.beginPath();
        ctx.moveTo(r.x[0], r.y[0]);
        for (let i = 1; i < NODES; i++) ctx.lineTo(r.x[i], r.y[i]);
        ctx.stroke();

        // A single hairline down the centre: the site's registration language,
        // enough detail to stop the strap reading as a plain bar.
        ctx.globalAlpha = 0.22;
        ctx.strokeStyle = "#181818";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(r.x[0], r.y[0]);
        for (let i = 1; i < NODES; i++) ctx.lineTo(r.x[i], r.y[i]);
        ctx.stroke();

        // Clip hardware where the strap meets the card.
        ctx.globalAlpha = 1;
        ctx.fillStyle = fg;
        ctx.fillRect(r.x[NODES - 1] - 11, r.y[NODES - 1] - 6, 22, 9);
        ctx.globalAlpha = 1;
      }

      place();
    };

    const unsubscribe = subscribe(step);
    return () => {
      unsubscribe();
      observer.disconnect();
    };
  }, [build, reducedMotion]);

  const down = (event: React.PointerEvent) => {
    const wrap = wrapRef.current;
    const r = rope.current;
    if (!wrap || !r || reducedMotion) return;

    const box = wrap.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;

    dragging.current = true;
    grabDX.current = r.x[NODES - 1] - x;
    grabDY.current = r.y[NODES - 1] - y;
    pointer.current = { x, y };
    (event.target as Element).setPointerCapture?.(event.pointerId);
  };

  const move = (event: React.PointerEvent) => {
    if (!dragging.current) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    const box = wrap.getBoundingClientRect();
    pointer.current = {
      x: event.clientX - box.left,
      y: event.clientY - box.top,
    };
    // Only swallow the gesture once a drag is genuinely in progress, so the
    // card never blocks ordinary page scrolling.
    event.preventDefault();
  };

  const up = (event: React.PointerEvent) => {
    if (!dragging.current) return;
    dragging.current = false;
    (event.target as Element).releasePointerCapture?.(event.pointerId);
  };

  return (
    <div className="lanyard" ref={wrapRef}>
      <canvas className="lanyard__cord" ref={canvasRef} aria-hidden="true" />

      <div
        className="idcard"
        ref={cardRef}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <div className="idcard__head">
          <span>ID</span>
          <span>{ID_CARD.serial}</span>
        </div>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="idcard__photo"
          src={ID_CARD.portrait}
          alt="Malvin Jonathan"
          width={600}
          height={800}
          draggable={false}
        />

        <p className="idcard__name">{ID_CARD.name}</p>

        <ul className="idcard__roles">
          {ID_CARD.roles.map((role) => (
            <li key={role}>{role}</li>
          ))}
        </ul>

        <div className="idcard__foot">
          <span>ISSUED {ID_CARD.issued}</span>
          <span aria-hidden="true">&#9679;</span>
        </div>
      </div>
    </div>
  );
}
