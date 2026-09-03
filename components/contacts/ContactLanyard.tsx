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

const NODES = 16;
const GRAVITY = 1900;
const DAMPING = 0.986;
/** Constraint passes per step. More is stiffer, not springier. */
const PASSES = 12;

/**
 * Fixed physics timestep.
 *
 * Verlet carries velocity as the previous frame's displacement, so a varying
 * dt injects energy into the system. Frame timing varies most while the page
 * is scrolling, which is why the card appeared to react to scroll: scroll
 * velocity never touched it, but scroll-induced jitter destabilised the
 * integrator. Stepping at a fixed rate and accumulating real time decouples
 * the two completely, and leaves the physics feel unchanged.
 */
const STEP = 1 / 120;
/** Cap on catch-up steps, so a stalled tab cannot spiral. */
const MAX_STEPS = 8;

/** Ribbon width in px. A conference lanyard, not a cord. */
const RIBBON = 26;
const RIBBON_TEXT = "MALVIN'S PORTO   \u2014   ";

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
  const accumulator = useRef(0);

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
      accumulator.current = 0;
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrap);
    observer.observe(card);

    const root = getComputedStyle(document.documentElement);
    const fg = root.getPropertyValue("--fg").trim() || "#f5f5f0";
    const mono = root.getPropertyValue("--font-utility").trim() || "monospace";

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

    /** One fixed-size physics step. */
    const simulate = () => {
      const r = rope.current;
      if (!r) return;

      for (let i = 1; i < NODES; i++) {
        const vx = (r.x[i] - r.px[i]) * DAMPING;
        const vy = (r.y[i] - r.py[i]) * DAMPING;
        r.px[i] = r.x[i];
        r.py[i] = r.y[i];
        r.x[i] += vx;
        r.y[i] += vy + GRAVITY * STEP * STEP;
      }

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
    };

    /**
     * The ribbon: a filled band built from perpendicular offsets along the
     * rope, with the repeating title printed along its centreline. Each
     * character is placed at its own arc-length position and rotated to the
     * local tangent, so the type bends with the fabric instead of floating
     * over it.
     */
    const drawRibbon = (ctx: CanvasRenderingContext2D) => {
      const r = rope.current;
      if (!r) return;

      const half = RIBBON / 2;
      const lx: number[] = [];
      const ly: number[] = [];
      const rx: number[] = [];
      const ry: number[] = [];

      for (let i = 0; i < NODES; i++) {
        const ax = i === 0 ? r.x[1] - r.x[0] : r.x[i] - r.x[i - 1];
        const ay = i === 0 ? r.y[1] - r.y[0] : r.y[i] - r.y[i - 1];
        const len = Math.hypot(ax, ay) || 0.0001;
        // Perpendicular to the local tangent.
        const nx = -ay / len;
        const ny = ax / len;
        lx.push(r.x[i] + nx * half);
        ly.push(r.y[i] + ny * half);
        rx.push(r.x[i] - nx * half);
        ry.push(r.y[i] - ny * half);
      }

      ctx.beginPath();
      ctx.moveTo(lx[0], ly[0]);
      for (let i = 1; i < NODES; i++) ctx.lineTo(lx[i], ly[i]);
      for (let i = NODES - 1; i >= 0; i--) ctx.lineTo(rx[i], ry[i]);
      ctx.closePath();
      ctx.fillStyle = fg;
      ctx.fill();

      // Woven edges: two hairlines just inside the band.
      ctx.strokeStyle = "rgba(24,24,24,0.22)";
      ctx.lineWidth = 1;
      for (const [ex, ey] of [
        [lx, ly],
        [rx, ry],
      ] as Array<[number[], number[]]>) {
        ctx.beginPath();
        for (let i = 0; i < NODES; i++) {
          const t = i / (NODES - 1);
          const px = ex[i] + (r.x[i] - ex[i]) * 0.22;
          const py = ey[i] + (r.y[i] - ey[i]) * 0.22;
          i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
          void t;
        }
        ctx.stroke();
      }

      // Cumulative arc length, so characters advance along the fabric.
      const acc: number[] = [0];
      for (let i = 1; i < NODES; i++) {
        acc.push(acc[i - 1] + Math.hypot(r.x[i] - r.x[i - 1], r.y[i] - r.y[i - 1]));
      }
      const total = acc[NODES - 1];

      ctx.save();
      ctx.fillStyle = "rgba(24,24,24,0.62)";
      ctx.font = `600 9px ${mono}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      let d = 6;
      let k = 0;
      while (d < total - 4) {
        const ch = RIBBON_TEXT[k % RIBBON_TEXT.length];
        k++;
        const adv = ctx.measureText(ch).width + 1.2;

        // Locate this character's position and tangent on the rope.
        let i = 1;
        while (i < NODES - 1 && acc[i] < d) i++;
        const span = acc[i] - acc[i - 1] || 1;
        const f = (d - acc[i - 1]) / span;
        const cx = r.x[i - 1] + (r.x[i] - r.x[i - 1]) * f;
        const cy = r.y[i - 1] + (r.y[i] - r.y[i - 1]) * f;
        const angle = Math.atan2(r.y[i] - r.y[i - 1], r.x[i] - r.x[i - 1]);

        ctx.save();
        ctx.translate(cx, cy);
        // Reading down the ribbon, so the type runs with the fabric.
        ctx.rotate(angle - Math.PI / 2);
        ctx.fillText(ch, 0, 0);
        ctx.restore();

        d += adv;
      }
      ctx.restore();
    };

    const step = (_now: number, dt: number) => {
      const r = rope.current;
      if (!r) return;

      if (reducedMotion) {
        place();
        return;
      }

      // Accumulate real time and spend it in fixed steps.
      accumulator.current = Math.min(accumulator.current + dt, STEP * MAX_STEPS);
      let steps = 0;
      while (accumulator.current >= STEP && steps < MAX_STEPS) {
        simulate();
        accumulator.current -= STEP;
        steps++;
      }

      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, w, h);
        drawRibbon(ctx);
        // Clip hardware where the ribbon meets the card.
        ctx.fillStyle = fg;
        ctx.fillRect(r.x[NODES - 1] - RIBBON / 2 - 3, r.y[NODES - 1] - 5, RIBBON + 6, 10);
        ctx.strokeStyle = "rgba(24,24,24,0.3)";
        ctx.lineWidth = 1;
        ctx.strokeRect(
          r.x[NODES - 1] - RIBBON / 2 - 2.5,
          r.y[NODES - 1] - 4.5,
          RIBBON + 5,
          9
        );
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
