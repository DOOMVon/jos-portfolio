type Point = [number, number];

interface Pose {
  x: number;
  /** Where the feet are. */
  y: number;
  tall: number;
  mood: "run" | "stand" | "air";
  /** Where he is in a stride, in radians. */
  phase: number;
  /** Seconds since he stopped, and how far he has straightened up. */
  stood?: number;
  lean?: number;
  /** Turns all of him, around the hip. */
  turn?: number;
}

/** Someone made of a few lines. `edge` keeps him readable in front of a drawing. */
export function drawFigure(
  ctx: CanvasRenderingContext2D,
  { x, y, tall, mood, phase, stood = 0, lean = 0, turn = 0 }: Pose,
  colour: string,
  edge?: string
): void {
  const air = mood === "air";
  const still = mood === "stand";
  const leg = tall * 0.27;
  const arm = tall * 0.19;
  const wave = still ? Math.sin(stood * 13) * Math.exp(-stood * 2.2) : 0;
  const tilt = still ? 0.16 * lean + wave * 0.12 : air ? 0.2 : 0.24;

  const legs = [0, Math.PI].map((shift) => {
    if (still) return shift === 0 ? [0.12, 0.06] : [-0.16, 0.04];
    if (air) return shift === 0 ? [1, 0.9] : [-0.55, 0.7];
    const p = phase + shift;
    return [0.18 + Math.sin(p) * 0.82, 0.22 + Math.max(0, Math.sin(p + 2.1)) * 1.45];
  });
  const arms = [Math.PI, 0].map((shift) => {
    if (still) return shift === 0 ? [-1.2 + wave, 0.5] : [1.1 - wave, 0.5];
    if (air) return shift === 0 ? [-1.5, 0.5] : [1.7, 0.6];
    return [Math.sin(phase + shift) * 0.95, 1.25];
  });

  const reach = Math.max(
    ...legs.map(([hip, knee]) => leg * Math.cos(hip) + leg * Math.cos(hip - knee))
  );
  const hip: Point = [x, y - reach];
  const neck: Point = [
    hip[0] + Math.sin(tilt) * tall * 0.3,
    hip[1] - Math.cos(tilt) * tall * 0.3,
  ];
  const bone = ([px, py]: Point, angle: number, length: number): Point => [
    px + Math.sin(angle) * length,
    py + Math.cos(angle) * length,
  ];
  const limbs: Point[][] = [
    ...legs.map(([a, bend]) => {
      const knee = bone(hip, a, leg);
      const foot = bone(knee, a - bend, leg);
      return [hip, knee, foot, [foot[0] + tall * 0.075, foot[1] - 1] as Point];
    }),
    ...arms.map(([a, bend]) => {
      const elbow = bone(neck, a, arm);
      return [neck, elbow, bone(elbow, a + bend, arm)];
    }),
    [hip, neck],
  ];
  const head = bone(neck, Math.PI - tilt, tall * 0.13);

  ctx.save();
  if (turn) {
    ctx.translate(hip[0], hip[1]);
    ctx.rotate(turn);
    ctx.translate(-hip[0], -hip[1]);
  }
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const coats: Array<[string, number]> = edge
    ? [
        [edge, 5],
        [colour, 0],
      ]
    : [[colour, 0]];
  for (const [style, extra] of coats) {
    ctx.strokeStyle = ctx.fillStyle = style;
    ctx.lineWidth = tall * 0.062 + extra;
    ctx.beginPath();
    for (const limb of limbs) {
      ctx.moveTo(...limb[0]);
      for (const point of limb.slice(1)) ctx.lineTo(...point);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(head[0], head[1], tall * 0.09 + extra / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
