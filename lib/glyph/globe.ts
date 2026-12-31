export interface Spot {
  x: number;
  y: number;
  /** From -1 at the back to 1 at the front. */
  z: number;
}

/** Where letter `i` of `count` sits on a turning ball, seen from slightly above. */
export function globeSpot(
  i: number,
  count: number,
  spin: number,
  radius: number,
  out: Spot
): void {
  const lat = 1 - (2 * (i + 0.5)) / count;
  const ring = Math.sqrt(1 - lat * lat);
  const a = i * 2.39996 + spin;
  const depth = Math.sin(a) * ring;
  out.x = Math.cos(a) * ring * radius;
  out.y = (-lat * 0.94 + depth * 0.34) * radius;
  out.z = depth * 0.94 + lat * 0.34;
}
