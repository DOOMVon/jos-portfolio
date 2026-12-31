"use client";

import { createContext, useContext } from "react";
import type { GlyphEngine } from "@/lib/glyph/engine";
import type { Horizon } from "@/lib/glyph/horizon";
import type { HeaderHandle } from "@/lib/header";

export interface GlyphApi {
  engine: () => GlyphEngine | null;
  introDone: boolean;
  revealed: boolean;
  horizon: React.RefObject<Horizon | null>;
  header: React.RefObject<HeaderHandle | null>;
  finale: React.RefObject<{ skip: () => void } | null>;
}

const GlyphContext = createContext<GlyphApi>({
  engine: () => null,
  introDone: false,
  revealed: false,
  horizon: { current: null },
  header: { current: null },
  finale: { current: null },
});

export const GlyphProvider = GlyphContext.Provider;

export function useGlyph(): GlyphApi {
  return useContext(GlyphContext);
}
