import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";

/**
 * Single swap point for the type system.
 *
 * Geist Sans stands in for Neue Haas Grotesk Display and Geist Mono stands in
 * for Helvetica Textbook. Both are neo-grotesque, both ship variable weights,
 * both are OFL.
 *
 * Loaded from the `geist` package rather than next/font/google: the files are
 * self-hosted, so the build needs no network and there is no third-party font
 * request at runtime.
 *
 * To move to the licensed faces, replace the two definitions below with
 * `next/font/local` declarations pointing at the woff2 files and keep the
 * `variable` names identical. Nothing else in the codebase changes: every
 * consumer reads `--font-geist-sans` / `--font-geist-mono` through the
 * `--font-display` / `--font-utility` tokens in styles/tokens.css.
 *
 *   import localFont from "next/font/local";
 *   export const display = localFont({
 *     src: [{ path: "./NeueHaasDisplay-Roman.woff2", weight: "500" }],
 *     variable: "--font-geist-sans",
 *     display: "swap",
 *   });
 *
 * The glyph engine reads its font stacks from GLYPH_FONT below, so the canvas
 * particle system follows the same swap automatically.
 */

export const display = GeistSans;
export const utility = GeistMono;

export const fontClassNames = `${display.variable} ${utility.variable}`;

/**
 * Font stack strings for canvas 2D, which cannot read CSS custom properties.
 * Resolved at runtime from the same variables so the swap stays in one place.
 */
export function resolveFontStack(variable: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(variable)
    .trim();
  return value ? `${value}, ${fallback}` : fallback;
}
