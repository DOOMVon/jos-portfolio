"use client";

import { useEffect, useRef } from "react";
import { layFoil } from "@/lib/foil";
import { useReducedMotion } from "@/lib/media";

/** Covers whatever it is put in with gold foil. */
export function Foil() {
  const ref = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();
  useEffect(() => (ref.current ? layFoil(ref.current, still) : undefined), [still]);
  return <canvas ref={ref} className="foil" aria-hidden="true" />;
}
