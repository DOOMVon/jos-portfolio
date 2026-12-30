import { token } from "../theme";

type Pen = CanvasRenderingContext2D;

/** How one project leaves the stage. Positions run from 0 to 1 across the picture. */
export interface Motion {
  /** What the letters form on the way. Opacity is brightness. */
  shapes: Array<(pen: Pen, w: number, h: number) => void>;
  /** When the letters reach and leave each shape, on a scale of 0 to 1. */
  keys: number[];
  /** Order in which the old picture lets go, and the new one comes back. */
  go: (x: number, y: number, noise: number) => number;
  come: (x: number, y: number, noise: number) => number;
  /** Letters drop instead of glide. */
  falls?: boolean;
  /** Shakes the picture before it breaks, in pixels. */
  quake?: number;
  /** Turns the first shape while it stands, in radians. */
  spin?: number;
  /** A line passes over the picture and frees what it has read. */
  scan?: boolean;
  /** The brightest letters come first in a shape, instead of the nearest. */
  graded?: boolean;
}

const fromBelow = (_x: number, y: number, noise: number) => (1 - y) * 0.7 + noise * 0.3;

function word(
  pen: Pen,
  text: string,
  w: number,
  h: number,
  x: number,
  y: number
): void {
  const family = token("--font-display", "sans-serif");
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.font = `600 100px ${family}`;
  const size = Math.min(h, (w / pen.measureText(text).width) * 100);
  pen.font = `600 ${size}px ${family}`;
  pen.fillText(text, x, y);
}

/** Pieces of the ground, broken along the lines halfway between them. */
const PIECES = [
  [0.12, 0.2],
  [0.4, 0.12],
  [0.7, 0.22],
  [0.93, 0.14],
  [0.22, 0.52],
  [0.52, 0.44],
  [0.82, 0.55],
  [0.08, 0.84],
  [0.38, 0.8],
  [0.64, 0.86],
  [0.92, 0.88],
];

const earthquake: Motion = {
  shapes: [
    (pen, w, h) => {
      pen.beginPath();
      pen.moveTo(0, h);
      const heap = [0.9, 0.8, 0.84, 0.7, 0.74, 0.62, 0.7, 0.66, 0.78, 0.74, 0.86, 0.92];
      heap.forEach((y, i) => pen.lineTo((i / (heap.length - 1)) * w, y * h));
      pen.lineTo(w, h);
      pen.fill();
    },
  ],
  keys: [0.5, 0.56],
  go: (x, y, noise) => {
    let near = 9;
    let next = 9;
    let piece = 0;
    PIECES.forEach(([px, py], i) => {
      const d = Math.hypot((x - px) * 1.33, y - py);
      if (d < near) {
        next = near;
        near = d;
        piece = i;
      } else if (d < next) next = d;
    });
    if (next - near < 0.035) return noise * 0.3;
    return 0.42 + ((piece * 7) % PIECES.length) * 0.05 + noise * 0.05;
  },
  come: fromBelow,
  falls: true,
  quake: 7,
};

const chart: Motion = {
  shapes: [
    (pen, w, h) => {
      const bars = [0.16, 0.24, 0.2, 0.34, 0.42, 0.38, 0.54, 0.64, 0.6, 0.82, 0.96];
      const step = w / bars.length;
      bars.forEach((value, i) => {
        pen.globalAlpha = 0.45 + value * 0.55;
        pen.fillRect(i * step + step * 0.14, h * (1 - value), step * 0.72, h * value);
      });
    },
  ],
  keys: [0.46, 0.6],
  go: (x, _y, noise) => x * 0.75 + noise * 0.25,
  come: fromBelow,
};

const recovery: Motion = {
  shapes: [
    (pen, w, h) => {
      const r = h * 0.33;
      pen.translate(w / 2, h / 2);
      pen.lineWidth = h * 0.13;
      for (let i = 0; i < 2; i++) {
        pen.beginPath();
        pen.arc(0, 0, r, 0.45, 2.55);
        pen.stroke();
        pen.save();
        pen.rotate(2.55);
        pen.beginPath();
        pen.moveTo(r - h * 0.14, 0);
        pen.lineTo(r + h * 0.14, 0);
        pen.lineTo(r, h * 0.17);
        pen.fill();
        pen.restore();
        pen.rotate(Math.PI);
      }
    },
  ],
  keys: [0.44, 0.6],
  go: (x, y, noise) => Math.min(1, Math.min(x, 1 - x, y, 1 - y) * 1.5 + noise * 0.3),
  come: (x, y, noise) =>
    Math.min(1, Math.hypot(x - 0.5, y - 0.5) * 1.05 + noise * 0.25),
  spin: 1.5,
};

/** House and moon: the same in Tetun Terik and Tetun Dili. */
const words: Motion = {
  shapes: [
    (pen, w, h) => {
      word(pen, "uma", w * 0.62, h * 0.62, w * 0.34, h * 0.27);
      word(pen, "fulan", w * 0.8, h * 0.56, w * 0.56, h * 0.72);
    },
  ],
  keys: [0.42, 0.64],
  go: (_x, y, noise) => y * 0.6 + noise * 0.4,
  come: (x, _y, noise) => x * 0.7 + noise * 0.3,
};

const grades: Motion = {
  shapes: [
    (pen, w, h) => {
      ["A", "B", "C"].forEach((grade, i) => {
        pen.globalAlpha = 1 - i * 0.27;
        word(pen, grade, w * 0.27, h * 0.62, w * (0.18 + i * 0.32), h * 0.52);
      });
    },
    (pen, w, h) => {
      pen.lineCap = "round";
      const grow = (
        x: number,
        y: number,
        angle: number,
        length: number,
        left: number
      ) => {
        const toX = x + Math.cos(angle) * length * 1.25;
        const toY = y - Math.sin(angle) * length;
        pen.globalAlpha = 0.75;
        pen.lineWidth = h * (0.008 + left * 0.006);
        pen.beginPath();
        pen.moveTo(x, y);
        pen.lineTo(toX, toY);
        pen.stroke();
        pen.globalAlpha = 1;
        pen.beginPath();
        pen.arc(toX, toY, h * (0.02 + left * 0.006), 0, Math.PI * 2);
        pen.fill();
        if (left === 0) return;
        for (const turn of [-0.52, 0.52]) {
          grow(toX, toY, angle + turn * (0.7 + left * 0.18), length * 0.8, left - 1);
        }
      };
      grow(w / 2, h, Math.PI / 2, h * 0.24, 4);
    },
  ],
  keys: [0.36, 0.45, 0.62, 0.7],
  go: (x, _y, noise) => x * 0.96 + noise * 0.04,
  come: (x, y, noise) =>
    Math.min(1, Math.hypot((x - 0.5) * 0.9, 1 - y) * 0.75 + noise * 0.2),
  scan: true,
  graded: true,
};

const skillTree: Motion = {
  shapes: [grades.shapes[1]],
  keys: [0.46, 0.6],
  go: (x, y, noise) => 1 - grades.come(x, y, noise),
  come: fromBelow,
};

/** Each project breaks the way its subject does. */
export const MOTIONS: Record<string, Motion> = {
  tanggap: earthquake,
  usahain: chart,
  eatbefore: recovery,
  tetungo: words,
  simaos: grades,
  adrift: skillTree,
};
