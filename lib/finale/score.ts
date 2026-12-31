/**
 * How loud each recording in public/sound is, 50 times a second, from 0 to z.
 * The shake and the vibration are read from here, so they move the way it sounds.
 */
const RATE = 50;
const BOOM =
  "qllrssotnoplnzplspqplonhlppilpqmijhidedgefgecedacbcdccbbdccdabababa999cc98aa7a78a8998978768d878756657465577666887765765a768a8854545546556784544544435664444344544434334325c634853432344332222121111100000000000000000000000";
const ROLL =
  "endjde7achghhfjhngagedbgdzdxogdgf9ch9hlggc8ba7akdgwufyohgfihkciimgkiacf89cdacueolg9fcb99dtmkgeafb89af9efjchd8cacqdooddjeec8sdejh8cg8ijolkef7b8a98swmxcnhfafadvflnbeqmgpidipfigafcldnicefqgcccebdiakldoiagibahb7sghhcefagbb9jbhkiadd9b9998ccadd9d97887f7ad79gb9g99cwhplgcggdphflogplfcfd8ac89nbjgi7bdbbabgdha";

const levels = (table: string) => Array.from(table, (c) => parseInt(c, 36) / 35);
const boom = levels(BOOM);
const roll = levels(ROLL);

function read(table: number[], t: number): number {
  const i = Math.floor(t);
  const a = table[i] ?? 0;
  return a + ((table[i + 1] ?? 0) - a) * (t - i);
}

/** Loudness of the boom, `t` seconds after it hits. */
export const boomAt = (t: number) => (t < 0 ? 0 : read(boom, t * RATE));

/** Seconds of the drum roll before it repeats. */
export const ROLL_S = roll.length / RATE;
export const rollAt = (t: number) => read(roll, (t % ROLL_S) * RATE);

const SLOT_MS = 60;
/** Browsers read no more than 99 numbers. */
const SLOTS = 46;

/** The boom for the motor of a phone: milliseconds on, off, on, off. */
export function pulses(power: number): number[] {
  const pattern: number[] = [];
  let on = 0;
  let off = 0;
  for (let i = 0; i < SLOTS; i++) {
    const level = boomAt((i * SLOT_MS) / 1000) * power;
    const buzz =
      level > 0.55 ? SLOT_MS : level > 0.12 ? Math.round(SLOT_MS * level) : 0;
    if (buzz === 0) {
      off += SLOT_MS;
      continue;
    }
    if (off > 0) {
      pattern.push(on, off);
      on = off = 0;
    }
    on += buzz;
    off = SLOT_MS - buzz;
  }
  if (on > 0) pattern.push(on);
  return pattern;
}
