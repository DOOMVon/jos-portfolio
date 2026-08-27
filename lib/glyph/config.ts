/**
 * Every tunable number for the glyph system lives here.
 * Phase durations are milliseconds.
 */

export type Phase =
  | "loading"
  | "field"
  | "collapse"
  | "wordmark"
  | "reveal"
  | "idle";

/**
 * Passive run: 5000 + 2200 + 780 + 1250 + 1000 = 10230ms.
 * Clicking during `field` jumps straight to `collapse`, so the floor is
 * 5000 + 300 (min dwell) + 780 + 1250 + 1000 = 8330ms.
 */
export const PHASES: Record<Exclude<Phase, "idle">, number> = {
  loading: 5000,
  field: 2200,
  collapse: 780,
  wordmark: 1250,
  reveal: 1000,
};

/**
 * Share of the loading phase the wavefront takes to cross the block. The
 * remainder holds the finished composition still before it unfolds into the
 * field, so the loading state lands as a held image rather than a sweep that
 * ends the instant it arrives.
 */
export const LOADING_FORM_RATIO = 0.72;

/** How long the field must run before a click is accepted. */
export const FIELD_MIN_DWELL = 300;

/** Particle budget per breakpoint. Chosen for a 60fps floor on mid hardware. */
export const DENSITY = {
  desktop: 2400,
  tablet: 1600,
  mobile: 1000,
} as const;

export const MAX_DPR = 2;

/**
 * Characters the system is built from. Ordered loosely light to heavy so a
 * particle's visual weight can be driven by its depth value.
 */
export const CHARSET = ".·:;-_=+*^~<>()[]{}/\\|itlfrJoscOSGPRTFLBM0#@%&";

/** Two weights per glyph gives per-particle weight variation for free. */
export const ATLAS_WEIGHTS = [300, 600] as const;
export const ATLAS_FONT_PX = 26;

/**
 * Per-phase springs. `c` is 2*sqrt(k) in every case, i.e. critically damped:
 * the particle reaches its target in the shortest time that produces no
 * overshoot. Overshoot is what makes assembly animations look bouncy and
 * cheap, so it is designed out rather than tuned away.
 */
export const SPRINGS = {
  loading: { k: 90, c: 19 },
  field: { k: 60, c: 15.5 },
  wordmark: { k: 55, c: 14.9 },
  reveal: { k: 140, c: 23.7 },
  hero: { k: 150, c: 24.5 },
} as const;

export const PHYSICS = {
  /** Collapse. */
  gravity: 2300,
  restitution: 0.24,
  floorRatio: 0.9,
  /** Per-particle floor variance, px. Stops the pile reading as a rule. */
  floorJitter: 34,
  /** Left-to-right cascade window, seconds. */
  cascade: 0.34,
  spinMax: 7,
} as const;

export const HERO = {
  /** Radius in CSS px of the cursor disturbance zone. */
  radius: 110,
  /** Max positional displacement at the centre of the zone. */
  displace: 16,
  /** Minimum ms between glyph swaps for a single particle. */
  swapInterval: 70,
  /** Ripple propagation speed, px per second. */
  waveSpeed: 900,
  /** Outward impulse at the ripple front. */
  waveImpulse: 380,
  /** Particles used for the decomposed quote. */
  density: 0.55,
} as const;

export const SESSION_KEY = "jo:intro:v1";
