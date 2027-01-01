"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { hangLight, type Hands } from "@/lib/daylight";
import { useReducedMotion } from "@/lib/media";
import { hasChosen, isDay, onLight, tintBrowser } from "@/lib/theme";

const nothing = () => {};
const onServer = () => false;

/** A ribbon that hangs from a line. Pull it, and the other light comes down with it. */
export function Daylight({
  strike = nothing,
}: {
  strike?: (x: number, speed: number) => void;
}) {
  const day = useSyncExternalStore(onLight, isDay, onServer);
  const still = useReducedMotion();
  const ribbonRef = useRef<HTMLButtonElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const handsRef = useRef<Hands | null>(null);
  const [mounted, setMounted] = useState(false);
  /** Until someone has pulled it once, it says what it does. */
  const [known, setKnown] = useState(true);

  useEffect(() => {
    setMounted(true);
    setKnown(hasChosen());
    tintBrowser();
    return onLight(() => setKnown(true));
  }, []);

  useEffect(() => {
    const ribbon = ribbonRef.current;
    const layer = layerRef.current;
    if (!mounted || !ribbon || !layer) return;
    const hands = hangLight(ribbon, layer, still, strike);
    handsRef.current = hands;
    return () => {
      hands.destroy();
      handsRef.current = null;
    };
  }, [mounted, still, strike]);

  if (!mounted) return null;
  const hint = day ? "PULL FOR NIGHT" : "PULL FOR DAYLIGHT";
  return (
    <>
      <button
        ref={ribbonRef}
        type="button"
        className="ribbon"
        role="switch"
        aria-checked={day}
        aria-label={`Daylight, ${hint}`}
        data-known={known}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          handsRef.current?.press(event.clientX, event.clientY);
        }}
        onPointerMove={(event) => handsRef.current?.move(event.clientX, event.clientY)}
        onPointerUp={() => handsRef.current?.release()}
        onPointerCancel={() => handsRef.current?.release(false)}
        onClick={({ detail }) => {
          // Only a key or a screen reader clicks without having pressed.
          if (detail === 0) handsRef.current?.drop();
        }}
      >
        <span className="ribbon__cloth" aria-hidden="true" />
        <span className="ribbon__hint" aria-hidden="true">
          {hint}
        </span>
      </button>
      {createPortal(
        <div ref={layerRef} className="daybreak" aria-hidden="true">
          <canvas />
          <span className="ribbon__cloth" />
        </div>,
        document.body
      )}
    </>
  );
}
