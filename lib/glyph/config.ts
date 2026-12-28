export type Phase =
  | "loading"
  | "field"
  | "collapse"
  | "wordmark"
  | "reveal"
  | "idle";

export const PHASES: Record<Exclude<Phase, "idle">, number> = {
  loading: 5000,
  field: 2200,
  collapse: 780,
  wordmark: 1250,
  reveal: 1000,
};

export const LOADING_FORM_RATIO = 0.72;

export const FIELD_MIN_DWELL = 300;

export const DENSITY = {
  desktop: 2400,
  tablet: 1600,
  mobile: 1000,
} as const;

export const MAX_DPR = 2;

export const CHARSET = ".·:;-_=+*^~<>()[]{}/\\|itlfrJoscOSGPRTFLBM0#@%&";

export const ATLAS_WEIGHTS = [300, 600] as const;
export const ATLAS_FONT_PX = 26;

/*
  critically damped: the particle reaches its target in the shortest time that produces no overshoot.
  Overshoot is what makes assembly animations look bouncy and cheap, so it is designed out rather than tuned...
*/
export const SPRINGS = {
  loading: { k: 90, c: 19 },
  field: { k: 60, c: 15.5 },
  wordmark: { k: 55, c: 14.9 },
  reveal: { k: 140, c: 23.7 },
  hero: { k: 150, c: 24.5 },
  hold: { k: 95, c: 19.5 },
  rebuild: { k: 62, c: 15.7 },
} as const;

export const PHYSICS = {
  gravity: 2300,
  restitution: 0.24,
  floorRatio: 0.9,
  floorJitter: 34,
  cascade: 0.34,
  spinMax: 7,
} as const;

export const HERO = {
  radius: 110,
  displace: 16,
  swapInterval: 70,
  waveSpeed: 900,
  waveImpulse: 380,
  density: 0.55,
} as const;

export const SESSION_KEY = "jo:intro:v1";

/** The landscape under the quote. Distances are fractions of the viewport height. */
export const HORIZON = {
  /** Picks the hills. Fixed, so every visitor opens on the same composed view. */
  seed: 10,
  rows: { desktop: 66, mobile: 56 },
  /** Each row is this much further away than the last, so near ground stays dense. */
  rowRatio: { desktop: 1.035, mobile: 1.041 },
  farZ: 9.2,
  gap: { near: 15, far: 7.5 },
  relief: 0.34,
  /** World width across the screen. Narrower on phones, or hills shrink to stripes. */
  span: { desktop: 3.4, mobile: 1.5 },
  /** Rows per second. Slow enough to notice only after a moment. */
  drift: 0.85,
  strength: 1,
  /** How much of the land survives behind the quote. */
  behindText: 0.16,
  riseTime: 2.4,
  idleAfter: 3,
  /** The land moves slowly enough that half the frames look the same as all of them. */
  frame: 1 / 31,
  /** It is soft texture, not type to read, so it does not need full retina density. */
  maxDpr: 1.5,
  /** Slower devices get wider columns, up to this factor, rather than a lower frame rate. */
  maxCoarse: 2.2,
  reach: 170,
  touchLift: 0.1,
  shockSpeed: 760,
  shockLift: 0.13,
} as const;

/** Press and hold: the quote gathers into a globe, bursts, lands, and rebuilds. */
export const HOLD = {
  /** A press shorter than this is still a click, and still only ripples. */
  delay: 170,
  chargeTime: 1500,
  minCharge: 0.14,
  gatherSpeed: 1500,
  gatherTime: 0.5,
  radius: 200,
  burst: 1150,
  gravity: 1700,
  fallTime: 1.05,
  returnSweep: 0.5,
  returnTime: 1.15,
} as const;

/** Flick while letting go and the globe flies until it hits an edge of the window. */
export const THROW = {
  /** Pointer speed, px/s, that counts as a throw rather than letting go. */
  minFlick: 420,
  /** Even a soft throw must reach a wall, and a wild one must stay visible. */
  minSpeed: 950,
  maxSpeed: 3400,
  gravity: 900,
  /** The globe trails the hand like something with mass. Slightly underdamped. */
  drag: { k: 210, c: 20 },
  /** How far speed can stretch it. */
  stretch: 0.42,
  /** Share of characters that stick to the glass; the rest spray back. */
  stick: 0.64,
  splatTime: 1.7,
} as const;
