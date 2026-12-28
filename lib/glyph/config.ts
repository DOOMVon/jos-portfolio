export type Phase =
  | "loading"
  | "field"
  | "collapse"
  | "wordmark"
  | "reveal"
  | "idle";

export const PHASES: Record<Exclude<Phase, "idle">, number> = {
  loading: 1800,
  field: 900,
  collapse: 780,
  wordmark: 1050,
  reveal: 900,
};

export const LOADING_FORM_RATIO = 0.72;

/** Ignores a stray click carried over from the previous page. */
export const SKIP_MIN_DWELL = 300;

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
