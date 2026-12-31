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

export const HORIZON = {
  /** Change this for different hills. */
  seed: 10,
  rows: { desktop: 66, mobile: 56 },
  rowRatio: { desktop: 1.035, mobile: 1.041 },
  farZ: 9.2,
  gap: { near: 15, far: 7.5 },
  relief: 0.34,
  span: { desktop: 3.4, mobile: 1.5 },
  drift: 0.85,
  strength: 1,
  behindText: 0.16,
  riseTime: 2.4,
  idleAfter: 3,
  frame: 1 / 31,
  maxDpr: 1.5,
  maxCoarse: 2.2,
  reach: 170,
  touchLift: 0.1,
  shockSpeed: 760,
  shockLift: 0.13,
} as const;

export const HOLD = {
  /** Milliseconds. Anything shorter is a click. */
  delay: 170,
  chargeTime: 1500,
  minCharge: 0.14,
  gatherSpeed: 1500,
  gatherTime: 0.5,
  /** How warm the ball gets while it charges. The one at the end gets hotter. */
  glow: 0.85,
  radius: 200,
  burst: 1150,
  gravity: 1700,
  fallTime: 1.05,
  returnSweep: 0.5,
  returnTime: 1.15,
} as const;

export const THROW = {
  /** Pixels per second. Slower than this just lets go. */
  minFlick: 420,
  minSpeed: 950,
  maxSpeed: 3400,
  gravity: 900,
  drag: { k: 210, c: 20 },
  stretch: 0.42,
  /** Share that clings to the edge, 0 to 1. */
  stick: 0.64,
  splatTime: 1.7,
} as const;

export const FOLD = {
  /** Milliseconds. */
  time: 380,
  stagger: 0.26,
  scatter: 26,
} as const;

export const STRING = {
  /** Pixels per second a wave travels. */
  speed: 1400,
  stiffness: 90,
  damping: 3.4,
  /** How far the cursor can bend it, and how far away it lets go. */
  bend: 18,
  reach: 26,
  limit: 46,
} as const;

export const KNOCK = {
  /** How much bigger a letter gets while it is loose. */
  grow: 2,
  waveSpeed: 1700,
  falloff: 420,
} as const;

export const PORTRAIT = {
  /** Width of one letter in pixels, and the fewest and most across the face. */
  cell: 6.6,
  minCols: 44,
  maxCols: 96,
  letter: 1.42,
  ambient: 0.55,
  gain: 1.25,
  /** Strength of the soft light beneath the letters, which holds fine lines together. */
  under: 0.5,
  /** Where the light rests, as a share of the picture, and how far in front. */
  lamp: { x: -0.05, y: 0.12, height: 0.85 },
  /** Seconds the light keeps moving on its own. */
  drift: 9,
  /** How the letters part around a moving hand: how wide and how far as shares of the picture, and how fast they close. */
  part: { reach: 0.17, spread: 0.085, close: 2.4 },
  /** The opening the pointer makes in the photo: its size as a share of the card's width, how ragged its edge is, and how the trail follows. */
  pane: { radius: 0.31, ragged: 0.28, follow: [16, 8, 4.5] },
  /** Pixels per second. Faster than this also throws them. */
  sweep: 1900,
  reach: 0.2,
  heal: { k: 46, c: 9.5 },
  rewrite: 0.55,
} as const;

export const PRINT = {
  /** Width of one letter in pixels, and the fewest and most across a picture. */
  cell: 8.4,
  minCols: 56,
  maxCols: 92,
  /** Size of a letter against its cell. */
  letter: 1.5,
  /** How far letters may stray outside the picture, in pixels. */
  bleed: 56,
  maxDpr: 1.5,
  /** Moments of one change, 0 to 1. Breaking up, in flight, coming together. */
  breaks: 0.3,
  leaves: 0.24,
  lands: 0.76,
  /** Difference between the first letter to leave and the last. */
  stagger: 0.16,
  /** How wide the letters swing on their way, as a share of the picture. */
  swing: 0.16,
  /** The most letters in the accent colour, halfway through a change. */
  warmth: 0.42,
  /** Head start of the first letters on the last, towards or from a shape. */
  lag: 0.08,
  /** The hole the pointer makes: its radius, how fast it closes, and how far letters move. */
  reach: 104,
  mend: 1.15,
  push: 18,
  /** Groups of equal brightness, and columns within one. Letters keep to their own. */
  tones: 14,
  columns: 12,
} as const;
