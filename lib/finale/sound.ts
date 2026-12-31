import { pulses, ROLL_S } from "./score";

/** Named after what is in them when built, so browsers can keep them for good. */
const FILES = [
  new URL("../../public/sound/boom.mp3", import.meta.url),
  new URL("../../public/sound/roll.mp3", import.meta.url),
];
const KEY = "jo:sound:v1";
const VOLUME = 0.8;
/** Silence before and after the part of the roll that repeats, in seconds. */
const ROLL_MARGIN = 0.1;
const LEAD = 0.012;

interface Roll {
  source: AudioBufferSourceNode;
  gain: GainNode;
  tone: BiquadFilterNode;
  since: number;
}

interface Tapes {
  boom: AudioBuffer;
  roll: AudioBuffer;
  /** Where the boom hits, in seconds. Decoders add a different silence in front. */
  hit: number;
}

function hitOf(buffer: AudioBuffer): number {
  const data = buffer.getChannelData(0);
  const i = data.findIndex((v) => Math.abs(v) > 0.25);
  return Math.max(0, i) / buffer.sampleRate;
}

/** Two real recordings, silent until someone turns them on. */
export class Sound {
  on = false;
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private tapes: Tapes | null = null;
  private loading = false;
  private roll: Roll | null = null;
  private due: AudioBufferSourceNode | null = null;

  constructor() {
    document.addEventListener("visibilitychange", this.onHidden);
  }

  destroy(): void {
    document.removeEventListener("visibilitychange", this.onHidden);
    void this.ctx?.close();
    this.ctx = null;
  }

  static wanted(): boolean {
    try {
      return window.localStorage.getItem(KEY) === "on";
    } catch {
      return false;
    }
  }

  /** Has to be called from a tap or a key, or the browser keeps it silent. */
  set(on: boolean): void {
    this.on = on;
    try {
      window.localStorage.setItem(KEY, on ? "on" : "off");
    } catch {
      // It still works until the page closes.
    }
    if (!on) {
      this.hush();
      vibrate(0);
      return;
    }
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.out = this.ctx.createGain();
      this.out.gain.value = VOLUME;
      this.out.connect(this.ctx.destination);
    }
    void this.ctx.resume();
    void this.load();
  }

  private async load(): Promise<void> {
    const { ctx } = this;
    if (!ctx || this.tapes || this.loading) return;
    this.loading = true;
    try {
      const [boom, roll] = await Promise.all(
        FILES.map(async (url) => {
          const file = await fetch(url);
          if (!file.ok) throw new Error(`${url}: ${file.status}`);
          return ctx.decodeAudioData(await file.arrayBuffer());
        })
      );
      this.tapes = { boom, roll, hit: hitOf(boom) };
    } catch {
      // The finale is complete without sound. The next tap tries again.
    }
    this.loading = false;
  }

  /** Wireless speakers play late, by this many seconds. */
  private get late(): number {
    const { ctx } = this;
    return Math.min(0.25, ctx?.outputLatency || ctx?.baseLatency || 0);
  }

  /** How far into the roll the ear is, in seconds, or null while there is none. */
  get beat(): number | null {
    if (!this.roll || !this.ctx) return null;
    return Math.max(0, this.ctx.currentTime - this.roll.since - this.late);
  }

  /** The roll, from 0 to 1. */
  rumble(level: number): void {
    const { ctx, out, tapes } = this;
    if (!this.on || !ctx || !out || !tapes) return;
    if (level < 0.01) {
      this.fade(0.25);
      return;
    }
    if (!this.roll) {
      const source = ctx.createBufferSource();
      const tone = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      source.buffer = tapes.roll;
      source.loop = true;
      source.loopStart = ROLL_MARGIN;
      source.loopEnd = ROLL_MARGIN + ROLL_S;
      tone.type = "lowpass";
      gain.gain.value = 0;
      source.connect(tone).connect(gain).connect(out);
      source.start(0, ROLL_MARGIN);
      this.roll = { source, tone, gain, since: ctx.currentTime };
    }
    const now = ctx.currentTime;
    this.roll.gain.gain.setTargetAtTime(level * level * 0.85, now, 0.08);
    this.roll.tone.frequency.setTargetAtTime(260 + level * level * 4200, now, 0.08);
  }

  private fade(seconds: number): void {
    const { ctx, roll } = this;
    if (!ctx || !roll) return;
    roll.gain.gain.cancelScheduledValues(ctx.currentTime);
    roll.gain.gain.setTargetAtTime(0, ctx.currentTime, seconds / 4);
    roll.source.stop(ctx.currentTime + seconds * 1.5);
    this.roll = null;
  }

  /** Everything stops, also a boom that has not hit yet. */
  hush(): void {
    this.fade(0.1);
    this.due?.stop();
    this.due = null;
  }

  /** Hits `wait` seconds from now, on the speaker and in the hand. */
  boom(power: number, wait: number): void {
    const { ctx, out, tapes } = this;
    if (!this.on || !ctx || !out || !tapes) return;
    const source = ctx.createBufferSource();
    const tone = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = tapes.boom;
    tone.type = "lowpass";
    tone.frequency.value = 700 + power * power * 15000;
    gain.gain.value = 0.3 + power * 0.7;
    source.connect(tone).connect(gain).connect(out);
    const lead = Math.min(LEAD, tapes.hit);
    source.start(
      Math.max(0, ctx.currentTime + wait - this.late - lead),
      tapes.hit - lead
    );
    source.onended = () => {
      if (this.due === source) this.due = null;
    };
    this.due = source;
  }

  private onHidden = (): void => {
    if (document.hidden) {
      this.hush();
      void this.ctx?.suspend();
    } else if (this.on) void this.ctx?.resume();
  };
}

/**
 * Only some phones have a motor that a page may use, and only after a first tap.
 * Before that, asking for it just fills the console with warnings.
 */
export function vibrate(pattern: number | number[]): void {
  if (navigator.userActivation?.hasBeenActive === false) return;
  navigator.vibrate?.(pattern);
}

/** The boom, in the hand. */
export const buzz = (power: number): void => vibrate(pulses(power));
