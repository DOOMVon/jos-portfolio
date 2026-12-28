"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef } from "react";
import { createLoop } from "@/lib/glyph/ticker";
import { ID_CARD } from "@/lib/contacts/content";
import { inSight } from "@/lib/media";
import { ink, mono, paper } from "@/lib/theme";

const NODES = 16;
const GRAVITY = 1900;
const DAMPING = 0.986;
const PASSES = 12;

// Fixed step: the rope gains energy if this varies.
const STEP = 1 / 120;
const MAX_STEPS = 8;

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
  const wakeRef = useRef<() => void>(() => {});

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

    const fg = paper();
    const dark = ink();
    const face = mono();
    const advance = new Map<string, number>();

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
      canvas.getContext("2d")?.setTransform(dpr, 0, 0, dpr, 0, 0);
      advance.clear();
      build(w, h, card.getBoundingClientRect().height || h * 0.5);
      accumulator.current = 0;
      wakeRef.current();
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrap);
    observer.observe(card);

    const place = () => {
      const r = rope.current;
      if (!r) return;
      const tipX = r.x[NODES - 1];
      const tipY = r.y[NODES - 1];
      const angle = Math.atan2(tipX - r.x[NODES - 3], tipY - r.y[NODES - 3]);
      card.style.transform = `translate(-50%, 0) translate(${tipX}px, ${tipY}px) rotate(${
        -angle * 34
      }deg)`;
    };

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

      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.strokeStyle = dark;
      ctx.lineWidth = 1;
      for (const [ex, ey] of [
        [lx, ly],
        [rx, ry],
      ] as Array<[number[], number[]]>) {
        ctx.beginPath();
        for (let i = 0; i < NODES; i++) {
          const px = ex[i] + (r.x[i] - ex[i]) * 0.22;
          const py = ey[i] + (r.y[i] - ey[i]) * 0.22;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.restore();

      const acc: number[] = [0];
      for (let i = 1; i < NODES; i++) {
        acc.push(acc[i - 1] + Math.hypot(r.x[i] - r.x[i - 1], r.y[i] - r.y[i - 1]));
      }
      const total = acc[NODES - 1];

      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = dark;
      ctx.font = `600 11px ${face}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      let d = 6;
      let k = 0;
      while (d < total - 4) {
        const ch = RIBBON_TEXT[k % RIBBON_TEXT.length];
        k++;
        let adv = advance.get(ch);
        if (adv === undefined) {
          adv = ctx.measureText(ch).width + 1.2;
          advance.set(ch, adv);
        }

        let i = 1;
        while (i < NODES - 1 && acc[i] < d) i++;
        const span = acc[i] - acc[i - 1] || 1;
        const f = (d - acc[i - 1]) / span;
        const cx = r.x[i - 1] + (r.x[i] - r.x[i - 1]) * f;
        const cy = r.y[i - 1] + (r.y[i] - r.y[i - 1]) * f;
        const angle = Math.atan2(r.y[i] - r.y[i - 1], r.x[i] - r.x[i - 1]);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(angle - Math.PI / 2);
        ctx.fillText(ch, 0, 0);
        ctx.restore();

        d += adv;
      }
      ctx.restore();
    };

    let inView = false;
    let still = 0;
    const io = new IntersectionObserver((entries) => {
      inView = inSight(entries);
      if (inView) wakeRef.current();
      else loop.sleep();
    });

    const step = (_now: number, dt: number) => {
      const r = rope.current;
      if (!r) return;

      accumulator.current = reducedMotion
        ? 0
        : Math.min(accumulator.current + dt, STEP * MAX_STEPS);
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
        ctx.fillStyle = fg;
        ctx.fillRect(r.x[NODES - 1] - RIBBON / 2 - 3, r.y[NODES - 1] - 5, RIBBON + 6, 10);
        ctx.globalAlpha = 0.3;
        ctx.strokeStyle = dark;
        ctx.lineWidth = 1;
        ctx.strokeRect(
          r.x[NODES - 1] - RIBBON / 2 - 2.5,
          r.y[NODES - 1] - 4.5,
          RIBBON + 5,
          9
        );
        ctx.globalAlpha = 1;
      }

      place();

      const n = NODES - 1;
      const moved = Math.abs(r.x[n] - r.px[n]) + Math.abs(r.y[n] - r.py[n]);
      still = !dragging.current && (reducedMotion || moved < 0.02) ? still + 1 : 0;
      if (still > 30) loop.sleep();
    };

    const loop = createLoop(step);
    wakeRef.current = () => {
      still = 0;
      if (inView) loop.wake();
    };
    io.observe(wrap);
    return () => {
      wakeRef.current = () => {};
      loop.sleep();
      io.disconnect();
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
    wakeRef.current();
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
    event.preventDefault();
  };

  const up = (event: React.PointerEvent) => {
    if (!dragging.current) return;
    dragging.current = false;
    wakeRef.current();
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

        <Image
          className="idcard__photo"
          src={ID_CARD.portrait}
          alt="Malvin Jonathan"
          sizes="264px"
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
