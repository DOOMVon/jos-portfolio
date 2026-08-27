"use client";

import { createContext, useContext } from "react";
import type { GlyphEngine } from "@/lib/glyph/engine";

export interface GlyphApi {
  /** Getter rather than the instance itself: the engine outlives no render. */
  engine: () => GlyphEngine | null;
  /** True once the intro has fully resolved and the page owns the screen. */
  introDone: boolean;
}

const GlyphContext = createContext<GlyphApi>({
  engine: () => null,
  introDone: false,
});

export const GlyphProvider = GlyphContext.Provider;

export function useGlyph(): GlyphApi {
  return useContext(GlyphContext);
}
