type TickFn = (now: number, dt: number) => void;

const subscribers = new Set<TickFn>();
let raf = 0;
let last = 0;
let bound = false;

function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000) || 0;
  last = now;

  for (const fn of subscribers) fn(now, dt);

  // The last subscriber may have just gone to sleep from inside its own tick.
  raf = subscribers.size > 0 ? requestAnimationFrame(frame) : 0;
}

function start(): void {
  if (raf || subscribers.size === 0) return;
  last = performance.now();
  raf = requestAnimationFrame(frame);
}

function stop(): void {
  if (!raf) return;
  cancelAnimationFrame(raf);
  raf = 0;
}

function onVisibility(): void {
  if (document.hidden) stop();
  else start();
}

export function subscribe(fn: TickFn): () => void {
  subscribers.add(fn);

  if (!bound && typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibility);
    bound = true;
  }
  start();

  return () => {
    subscribers.delete(fn);
    if (subscribers.size === 0) stop();
  };
}

/**
 * A subscription that can sleep. A live rAF makes the browser produce a frame even when
 * nothing has changed, so anything at rest should let go of the ticker until it is needed.
 */
export function createLoop(fn: TickFn): { wake: () => void; sleep: () => void } {
  let release: (() => void) | null = null;
  return {
    wake: () => {
      if (!release) release = subscribe(fn);
    },
    sleep: () => {
      release?.();
      release = null;
    },
  };
}
