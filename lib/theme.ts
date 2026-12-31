const cache = new Map<string, string>();

export function token(name: string, fallback: string): string {
  const hit = cache.get(name);
  if (hit) return hit;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  if (!value) return fallback;
  cache.set(name, value);
  return value;
}

export const ink = () => token("--bg", "#181816");
export const paper = () => token("--fg", "#f5f5f0");
export const accent = () => token("--accent", "#dcb844");
/** Gold from its shaded side to its glint. */
export const golds = () => [
  token("--accent-shade", "#c2982f"),
  accent(),
  token("--accent-light", "#fbee9c"),
];
export const mono = () => token("--font-utility", "monospace");
