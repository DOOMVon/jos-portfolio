/** A ball, or a card with a round end at `a` and at `b`. */
export interface Body {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** Where both ends were one step ago. */
  pax: number;
  pay: number;
  pbx: number;
  pby: number;
  r: number;
  /** Distance between the ends. 0 for a ball. */
  length: number;
  angle: number;
  /** Pixels per second, at its fastest end. */
  speed: number;
}

export interface Solid {
  pts: number[];
}

const STEP = 1 / 120;
const PASSES = 3;

export function body(x: number, y: number, r: number, length = 0, tilt = 0): Body {
  const dx = (Math.cos(tilt) * length) / 2;
  const dy = (Math.sin(tilt) * length) / 2;
  const [ax, ay, bx, by] = [x - dx, y - dy, x + dx, y + dy];
  return {
    ax,
    ay,
    bx,
    by,
    pax: ax,
    pay: ay,
    pbx: bx,
    pby: by,
    r,
    length,
    angle: 0,
    speed: 0,
  };
}

/** Small position based physics, enough for cards and balls on drawn lines. */
export class World {
  bodies: Body[] = [];
  private lag = 0;

  constructor(
    private gravity: number,
    private grip: number,
    /** Half the thickness of a line. */
    private thick: number
  ) {}

  /** Moves everything and returns the fastest speed, in pixels per second. */
  step(dt: number, solids: Solid[]): number {
    this.lag = Math.min(0.05, this.lag + dt);
    let fastest = 0;
    while (this.lag >= STEP) {
      this.lag -= STEP;
      fastest = this.advance(solids);
    }
    return fastest;
  }

  private advance(solids: Solid[]): number {
    const fall = this.gravity * STEP * STEP;
    for (const b of this.bodies) {
      const { ax, ay, bx, by } = b;
      b.ax += (ax - b.pax) * 0.998;
      b.ay += (ay - b.pay) * 0.998 + fall;
      b.bx += (bx - b.pbx) * 0.998;
      b.by += (by - b.pby) * 0.998 + fall;
      b.pax = ax;
      b.pay = ay;
      b.pbx = bx;
      b.pby = by;
    }
    for (let pass = 0; pass < PASSES; pass++) {
      for (let i = 0; i < this.bodies.length; i++) {
        for (let j = i + 1; j < this.bodies.length; j++) {
          this.meet(this.bodies[i], this.bodies[j]);
        }
      }
      for (const b of this.bodies) {
        if (b.length > 0) stiffen(b);
        for (const solid of solids) this.rest(b, solid.pts, pass === 0);
      }
    }
    let fastest = 0;
    for (const b of this.bodies) {
      b.speed =
        Math.max(
          Math.hypot(b.ax - b.pax, b.ay - b.pay),
          Math.hypot(b.bx - b.pbx, b.by - b.pby)
        ) / STEP;
      fastest = Math.max(fastest, b.speed);
    }
    return fastest;
  }

  private rest(b: Body, pts: number[], first: boolean): void {
    const reach = b.r + this.thick;
    const spots = b.length > 0 ? Math.max(2, Math.ceil(b.length / b.r) + 1) : 1;
    for (let k = 0; k < spots; k++) {
      const f = spots === 1 ? 0 : k / (spots - 1);
      const x = b.ax + (b.bx - b.ax) * f;
      const y = b.ay + (b.by - b.ay) * f;
      let near = reach;
      let nx = 0;
      let ny = 0;
      for (let i = 0; i + 3 < pts.length; i += 2) {
        const x0 = pts[i];
        const y0 = pts[i + 1];
        const x1 = pts[i + 2];
        const y1 = pts[i + 3];
        if (x < Math.min(x0, x1) - reach || x > Math.max(x0, x1) + reach) continue;
        const ex = x1 - x0;
        const ey = y1 - y0;
        const t = Math.max(
          0,
          Math.min(1, ((x - x0) * ex + (y - y0) * ey) / (ex * ex + ey * ey || 1))
        );
        const dx = x - (x0 + ex * t);
        const dy = y - (y0 + ey * t);
        const d = Math.hypot(dx, dy);
        if (d >= near) continue;
        near = d;
        nx = d > 0.001 ? dx / d : 0;
        ny = d > 0.001 ? dy / d : -1;
      }
      if (near >= reach) continue;
      push(b, f, nx * (reach - near), ny * (reach - near));
      if (!first) continue;
      // Friction, along the line.
      const vx = x - (b.pax + (b.pbx - b.pax) * f);
      const vy = y - (b.pay + (b.pby - b.pay) * f);
      const along = -vx * ny + vy * nx;
      const drag = along * this.grip;
      b.pax += -ny * drag;
      b.pay += nx * drag;
      b.pbx += -ny * drag;
      b.pby += nx * drag;
      if (b.length === 0) b.angle += along / b.r;
    }
  }

  private meet(a: Body, b: Body): void {
    const reach = a.r + b.r;
    const gap = (a.length + b.length) / 2 + reach;
    if (Math.abs(a.ax + a.bx - b.ax - b.bx) / 2 > gap) return;
    if (Math.abs(a.ay + a.by - b.ay - b.by) / 2 > gap) return;
    const na = a.length > 0 ? Math.ceil(a.length / a.r) + 1 : 1;
    const nb = b.length > 0 ? Math.ceil(b.length / b.r) + 1 : 1;
    for (let i = 0; i < na; i++) {
      const f = na === 1 ? 0 : i / (na - 1);
      for (let j = 0; j < nb; j++) {
        const g = nb === 1 ? 0 : j / (nb - 1);
        const dx = b.ax + (b.bx - b.ax) * g - a.ax - (a.bx - a.ax) * f;
        const dy = b.ay + (b.by - b.ay) * g - a.ay - (a.by - a.ay) * f;
        const d = Math.hypot(dx, dy);
        if (d >= reach || d < 0.001) continue;
        const half = (reach - d) / 2 / d;
        push(a, f, -dx * half, -dy * half);
        push(b, g, dx * half, dy * half);
      }
    }
  }
}

/** Moves the spot at share `f` along a card, and the ends with it. */
function push(b: Body, f: number, dx: number, dy: number): void {
  if (b.length === 0) {
    b.ax += dx;
    b.ay += dy;
    b.bx = b.ax;
    b.by = b.ay;
    return;
  }
  const share = 1 / ((1 - f) * (1 - f) + f * f);
  b.ax += dx * (1 - f) * share;
  b.ay += dy * (1 - f) * share;
  b.bx += dx * f * share;
  b.by += dy * f * share;
}

function stiffen(b: Body): void {
  const dx = b.bx - b.ax;
  const dy = b.by - b.ay;
  const d = Math.hypot(dx, dy) || 1;
  const off = ((d - b.length) / d) * 0.5;
  b.ax += dx * off;
  b.ay += dy * off;
  b.bx -= dx * off;
  b.by -= dy * off;
}
