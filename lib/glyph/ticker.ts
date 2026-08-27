/**
 * One requestAnimationFrame loop for the entire page.
 *
 * The glyph engine and the navigation scramble both subscribe here. Two
 * independent rAF loops would double the scheduling overhead and, worse,
 * would drift out of phase with each other on a loaded main thread.
 *
 * Pauses on tab blur so a backgrounded tab costs nothing.
 */

type TickFn = (now: number, dt: number) => void;

const subscribers = new Set<TickFn>();
let raf = 0;
let last = 0;
let bound = false;

function frame(now: number): void {
  // Clamped so a stalled tab or a breakpoint never delivers a huge dt that
  // launches every particle off screen.
  const dt = Math.min(0.05, (now - last) / 1000) || 0;
  last = now;

  for (const fn of subscribers) fn(now, dt);

  raf = requestAnimationFrame(frame);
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
