type TickFn = (now: number, dt: number) => void;

const subscribers = new Set<TickFn>();
let raf = 0;
let last = 0;
let bound = false;

function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000) || 0;
  last = now;

  for (const fn of subscribers) fn(now, dt);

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

/** Releases the frame loop while nothing is moving. */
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
