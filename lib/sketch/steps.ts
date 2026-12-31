const KEY = "jo:steps:v1";
export const GOAL = 6000;

export function readSteps(): number {
  try {
    const steps = Number(window.localStorage.getItem(KEY)) || 0;
    return Math.max(0, Math.min(GOAL, steps));
  } catch {
    return 0;
  }
}

export function saveSteps(steps: number): void {
  try {
    window.localStorage.setItem(KEY, String(steps));
  } catch {
    // Counting still works until the page closes.
  }
}
