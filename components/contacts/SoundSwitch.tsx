"use client";

import { boomAt } from "@/lib/finale/score";
import { useScramble } from "@/lib/scramble";

const BARS = 22;
/** The first seconds of the recording, as it really sounds. */
const WAVE = Array.from({ length: BARS }, (_, i) => {
  const loud = Math.pow(boomAt(0.02 + (i / BARS) * 3.7), 0.62);
  const half = Math.max(0.6, loud * 7);
  return `M${i * 3 + 1} ${(8 - half).toFixed(1)}V${(8 + half).toFixed(1)}`;
}).join("");

export function SoundSwitch({
  on,
  onChange,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const text = on ? "SOUND ON" : "TURN SOUND ON";
  const { ref, start } = useScramble(text);

  return (
    <button
      type="button"
      className="switch"
      aria-pressed={on}
      aria-label="Turn sound on"
      onClick={() => onChange(!on)}
      onPointerEnter={(e) => {
        if (e.pointerType !== "touch") start();
      }}
    >
      <svg className="switch__wave" viewBox={`0 0 ${BARS * 3} 16`} aria-hidden="true">
        <path d={WAVE} />
      </svg>
      <span key={text} ref={ref as React.RefObject<HTMLSpanElement>}>
        {text}
      </span>
    </button>
  );
}
