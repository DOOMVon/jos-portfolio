"use client";

import { createContext, useContext } from "react";
import type { GlyphEngine } from "@/lib/glyph/engine";
import type { Horizon } from "@/lib/glyph/horizon";

export interface GlyphApi {
  engine: () => GlyphEngine | null;
  introDone: boolean;
  /** True from the moment the wordmark starts turning into the landing. */
  revealed: boolean;
  horizon: React.RefObject<Horizon | null>;
}

const GlyphContext = createContext<GlyphApi>({
  engine: () => null,
  introDone: false,
  revealed: false,
  horizon: { current: null },
});

export const GlyphProvider = GlyphContext.Provider;

export function useGlyph(): GlyphApi {
  return useContext(GlyphContext);
}
