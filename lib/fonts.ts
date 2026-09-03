import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";

export const display = GeistSans;
export const utility = GeistMono;

export const fontClassNames = `${display.variable} ${utility.variable}`;

export function resolveFontStack(variable: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(variable)
    .trim();
  return value ? `${value}, ${fallback}` : fallback;
}
