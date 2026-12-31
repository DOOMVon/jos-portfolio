"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { STRING } from "@/lib/glyph/config";
import { createLoop } from "@/lib/glyph/ticker";

export interface NavStringHandle {
  /** Strike it at a point, in viewport x. Negative velocity is upwards. */
  strike: (x: number, velocity: number) => void;
  y: () => number;
}

const STEP = 1 / 120;
/** The coloured end of the progress line, as a share of the whole. */
const TIP = 0.028;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export const NavString = forwardRef<NavStringHandle, { still: boolean }>(
  function NavString({ still }, handle) {
    const svgRef = useRef<SVGSVGElement>(null);
    const readRef = useRef<SVGPathElement>(null);
    const tipRef = useRef<SVGPathElement>(null);
    const api = useRef<NavStringHandle>({ strike: () => {}, y: () => 0 });

    useImperativeHandle(handle, () => ({
      strike: (x, velocity) => api.current.strike(x, velocity),
      y: () => api.current.y(),
    }));

    useEffect(() => {
      const read = readRef.current;
      const tip = tipRef.current;
      if (!read || !tip) return;
      let travel = 1;
      let shown = "";
      const fill = () => {
        const at = clamp(window.scrollY / travel, 0, 1);
        const share = at.toFixed(3);
        if (share === shown) return;
        shown = share;
        tip.style.strokeDasharray = `0 ${Math.max(0, at - TIP).toFixed(3)} ${TIP} 2`;
        read.style.strokeDasharray = `${share} 2`;
        read.style.opacity = share === "0.000" ? "0" : "1";
      };
      const measure = () => {
        travel = Math.max(
          1,
          document.documentElement.scrollHeight - window.innerHeight
        );
        fill();
      };
      const observer = new ResizeObserver(measure);
      observer.observe(document.body);
      window.addEventListener("resize", measure);
      window.addEventListener("scroll", fill, { passive: true });
      return () => {
        observer.disconnect();
        window.removeEventListener("resize", measure);
        window.removeEventListener("scroll", fill);
      };
    }, []);

    useEffect(() => {
      const svg = svgRef.current;
      if (!svg) return;
      const paths = svg.querySelectorAll("path");

      let width = 0;
      let nodes = 0;
      let gap = 1;
      let u = new Float32Array(0);
      let v = new Float32Array(0);
      let held = -1;
      let pull = 0;
      let debt = 0;
      let lastY = -1;

      const draw = () => {
        let d = "M0 0.5";
        for (let i = 1; i < nodes - 1; i++) {
          const x = i * gap;
          const y = u[i] + 0.5;
          const next = u[i + 1] + 0.5;
          d += `Q${x.toFixed(1)} ${y.toFixed(2)} ${(x + gap / 2).toFixed(1)} ${(
            (y + next) /
            2
          ).toFixed(2)}`;
        }
        d += `L${width} 0.5`;
        for (const path of paths) path.setAttribute("d", d);
      };

      const rest = () => {
        u.fill(0);
        v.fill(0);
        for (const path of paths) path.setAttribute("d", `M0 0.5L${width} 0.5`);
        svg.dataset.moving = "false";
      };

      const loop = createLoop((_now, dt) => {
        debt = Math.min(debt + dt, STEP * 6);
        const tension = (STRING.speed / gap) ** 2;
        const drag = Math.exp(-STRING.damping * STEP);
        while (debt >= STEP) {
          debt -= STEP;
          for (let i = 1; i < nodes - 1; i++) {
            const a =
              (u[i - 1] - 2 * u[i] + u[i + 1]) * tension -
              u[i] * STRING.stiffness;
            v[i] = (v[i] + a * STEP) * drag;
          }
          for (let i = 1; i < nodes - 1; i++) u[i] += v[i] * STEP;
          if (held > 0) {
            u[held] += (pull - u[held]) * 0.35;
            v[held] = 0;
          }
        }

        let energy = 0;
        for (let i = 1; i < nodes - 1; i++) {
          u[i] = clamp(u[i], -STRING.limit, STRING.limit);
          energy = Math.max(energy, Math.abs(u[i]) + Math.abs(v[i]) * 0.02);
        }
        if (energy < 0.12 && held < 0) {
          rest();
          loop.sleep();
          return;
        }
        draw();
      });

      const wake = () => {
        svg.dataset.moving = "true";
        loop.wake();
      };

      const measure = () => {
        width = svg.clientWidth;
        nodes = Math.max(18, Math.round(width / 22));
        gap = width / (nodes - 1);
        u = new Float32Array(nodes);
        v = new Float32Array(nodes);
        held = -1;
        loop.sleep();
        rest();
      };
      const at = (x: number) => clamp(Math.round(x / gap), 1, nodes - 2);

      api.current = {
        y: () => svg.getBoundingClientRect().top,
        strike: (x, velocity) => {
          if (still || nodes === 0) return;
          const centre = at(x - svg.getBoundingClientRect().left);
          for (let i = 1; i < nodes - 1; i++) {
            const off = (i - centre) / 2.2;
            v[i] += velocity * Math.exp(-off * off);
          }
          wake();
        },
      };

      const onPointer = (event: PointerEvent) => {
        if (event.pointerType === "touch") return;
        const y = event.clientY;
        const before = lastY;
        lastY = y;
        if (held < 0 && Math.min(y, before) > 160) return;

        const box = svg.getBoundingClientRect();
        const off = y - box.top;
        const inside = event.clientX > box.left && event.clientX < box.right;
        if (held > 0 && (!inside || Math.abs(off) > STRING.reach)) {
          held = -1;
          return;
        }
        const crossed = before >= 0 && (before - box.top) * off <= 0;
        if (!inside || (held < 0 && !crossed)) return;
        held = at(event.clientX - box.left);
        pull = clamp(off, -STRING.bend, STRING.bend);
        wake();
      };

      const observer = new ResizeObserver(measure);
      observer.observe(svg);
      if (!still) {
        window.addEventListener("pointermove", onPointer, { passive: true });
      }
      return () => {
        observer.disconnect();
        window.removeEventListener("pointermove", onPointer);
        loop.sleep();
      };
    }, [still]);

    return (
      <svg ref={svgRef} className="nav__string" aria-hidden="true">
        <path className="nav__line" />
        <path ref={readRef} className="nav__read" pathLength={1} />
        <path ref={tipRef} className="nav__tip" pathLength={1} />
      </svg>
    );
  }
);
