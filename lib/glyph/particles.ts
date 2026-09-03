/*
  One allocation for the life of the page. Nothing inside the animation loop
  ever allocates, which is what keeps the GC out of the frame budget at 2400 particles.
*/
export interface ParticleBuffer {
  capacity: number;
  count: number;

  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;

  tx: Float32Array;
  ty: Float32Array;

  hx: Float32Array;
  hy: Float32Array;

  rot: Float32Array;
  vrot: Float32Array;
  scale: Float32Array;
  alpha: Float32Array;
  targetAlpha: Float32Array;

  /** Index into the glyph atlas. */
  glyph: Uint16Array;
  lastSwap: Float32Array;
  hit: Uint8Array;
  delay: Float32Array;

  seed: Float32Array;
  u: Float32Array;
  depth: Float32Array;
}

export function createParticles(capacity: number): ParticleBuffer {
  const f = () => new Float32Array(capacity);
  const p: ParticleBuffer = {
    capacity,
    count: 0,
    x: f(),
    y: f(),
    vx: f(),
    vy: f(),
    tx: f(),
    ty: f(),
    hx: f(),
    hy: f(),
    rot: f(),
    vrot: f(),
    scale: f(),
    alpha: f(),
    targetAlpha: f(),
    glyph: new Uint16Array(capacity),
    lastSwap: f(),
    hit: new Uint8Array(capacity),
    delay: f(),
    seed: f(),
    u: f(),
    depth: f(),
  };

  for (let i = 0; i < capacity; i++) {
    p.seed[i] = Math.random();
    p.u[i] = i / capacity;
    p.scale[i] = 1;
  }

  return p;
}

export function resetMotion(p: ParticleBuffer): void {
  p.vx.fill(0);
  p.vy.fill(0);
  p.vrot.fill(0);
  p.rot.fill(0);
  p.hit.fill(0);
}
