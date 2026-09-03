"use client";

import { createContext, useContext } from "react";
import type { GlyphEngine } from "@/lib/glyph/engine";

export interface GlyphApi {
  engine: () => GlyphEngine | null;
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
