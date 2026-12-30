import { CHARSET } from "../../glyph/config";
import { sampleText, type MaskSample } from "../../glyph/targets/textMask";
import { ink, token } from "../../theme";
import { clamp, Sketch, type Line, type Move } from "../sketch";

interface Source {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** The group it is connected to. */
  group: number;
  lit: number;
}

interface Grain {
  x: number;
  y: number;
  tx: number;
  ty: number;
  char: string;
  delay: number;
  bow: number;
}

const FORM_S = 1.15;

/** Connect three unrelated things and their letters become one idea. */
export class Threads extends Sketch {
  private sources: Source[] = [];
  private groups = new Map<Line, number>();
  private grains: Grain[] = [];
  private won = 0;

  protected get thread(): string {
    return "SOMEWHERE UNRELATED ";
  }
  protected get kept(): boolean {
    return false;
  }

  protected arrange(): void {
    const { w, h, size } = this;
    const place = (text: string, x: number, y: number): Source => ({
      text,
      x: w * x,
      y: h * y,
      w: text.length * size * 0.64 + size * 1.8,
      h: size * 2.5,
      group: 0,
      lit: 0,
    });
    this.sources = [
      place("FILM", 0.2, 0.28),
      place("SONG", 0.8, 0.4),
      place("CONVERSATION", 0.36, 0.78),
    ];
  }

  protected restart(): void {
    this.sources.forEach((source, i) => {
      source.group = i;
      source.lit = 0;
    });
    this.groups.clear();
    this.grains = [];
    this.won = 0;
  }

  protected demo(): Move[] {
    const [film, song, talk] = this.sources;
    const bow = (a: Source, b: Source, by: number): Array<[number, number]> =>
      Array.from({ length: 11 }, (_, i) => {
        const t = i / 10;
        return [
          a.x + (b.x - a.x) * t,
          a.y + (b.y - a.y) * t + Math.sin(t * Math.PI) * by,
        ];
      });
    return [
      { seconds: 0.8, path: bow(film, song, -this.h * 0.05) },
      { seconds: 0.9, path: bow(talk, song, this.h * 0.05) },
    ];
  }

  protected drawing(line: Line, x: number, y: number): void {
    if (this.won > 0) return;
    let group = this.groups.get(line);
    if (group === undefined) {
      group = 10 + this.groups.size;
      this.groups.set(line, group);
    }
    for (const other of this.lines) {
      const theirs = this.groups.get(other);
      if (other === line || theirs === undefined || theirs === group) continue;
      const { pts } = other;
      for (let i = 0; i < pts.length; i += 2) {
        if (Math.hypot(pts[i] - x, pts[i + 1] - y) > 11) continue;
        this.join(group, theirs);
        break;
      }
    }
    for (const source of this.sources) {
      const near =
        Math.abs(x - source.x) < source.w / 2 + 8 &&
        Math.abs(y - source.y) < source.h / 2 + 8;
      if (!near) continue;
      if (source.lit === 0) {
        source.lit = 0.001;
        this.ripple(source.x, source.y, 0.7);
      }
      if (source.group !== this.groups.get(line)) {
        this.join(this.groups.get(line)!, source.group);
      }
    }
    if (
      this.sources.every(
        (source) => source.lit > 0 && source.group === this.sources[0].group
      )
    ) {
      this.won = 0.001;
    }
  }

  private join(into: number, from: number): void {
    for (const source of this.sources) if (source.group === from) source.group = into;
    for (const [line, group] of this.groups) {
      if (group === from) this.groups.set(line, into);
    }
  }

  protected rubbed(): void {
    // Cut lines start over, or the words would stay connected through the gap.
    if (this.won === 0 && this.groups.size > 0) this.restart();
  }

  protected play(dt: number): boolean {
    let busy = false;
    for (const source of this.sources) {
      if (source.lit > 0 && source.lit < 1) {
        source.lit = Math.min(1, source.lit + dt * 4);
        busy = true;
      }
    }
    if (this.won === 0) return busy;
    const before = this.won;
    this.won += dt;
    if (before < 0.4 && this.won >= 0.4) this.gather();
    if (before < 1.75 && this.won >= 1.75) {
      this.say("IT USUALLY CAME FROM SOMEWHERE UNRELATED.", this.h * 0.74, this.grains);
    }
    return this.won < FORM_S + 2.2;
  }

  /** Everything connected flows into the word. */
  private gather(): void {
    const { w, h } = this;
    const sample: MaskSample = sampleText(
      {
        lines: ["IDEA"],
        fontStack: token("--font-display", "sans-serif"),
        weight: 600,
        widthRatio: 1,
        maxWidth: w * 0.74,
        centerX: w / 2,
        centerY: h * 0.46,
        tracking: -0.03,
        lineHeight: 1,
      },
      900
    );
    const from: Array<{ x: number; y: number }> = [];
    for (const { letters } of this.lines) from.push(...letters);
    for (const { x, y, w: wide, text } of this.sources) {
      for (let i = 0; i < text.length * 3; i++) {
        from.push({ x: x + (Math.random() - 0.5) * wide, y });
      }
    }
    this.breakLines();
    this.ripple(w / 2, h * 0.46, 1.4);
    this.grains = Array.from({ length: sample.count }, (_, i) => {
      const source = from[(Math.random() * from.length) | 0];
      return {
        x: source.x,
        y: source.y,
        tx: sample.x[i],
        ty: sample.y[i],
        char: CHARSET[(CHARSET.length * (0.45 + Math.random() * 0.55)) | 0],
        delay: Math.random() * 0.42,
        bow: (Math.random() - 0.5) * 150,
      };
    });
  }

  protected paintOver(): void {
    const { ctx, size } = this;
    const gone = clamp((this.won - 0.4) * 3, 0, 1);
    for (const { text, x, y, w, h, lit } of this.sources) {
      const alpha = 1 - gone;
      if (alpha <= 0) continue;
      this.card(text, x, y, w, h, 0, false, alpha);
      if (lit <= 0) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - w / 2, y - h / 2, w * lit, h);
      ctx.clip();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ink();
      ctx.fillRect(x - w / 2, y - h / 2, w, h);
      this.word(text, x, y, size, 0, alpha, true);
      ctx.restore();
    }
    const time = this.won - 0.4;
    const small = this.w * 0.0195;
    for (const { x, y, tx, ty, char, delay, bow } of this.grains) {
      const t = clamp((time - delay) / (FORM_S - 0.42), 0, 1);
      if (t <= 0) continue;
      const e = 1 - Math.pow(1 - t, 3);
      const swing = Math.sin(e * Math.PI) * bow;
      this.stamp(
        char,
        x + (tx - x) * e + swing,
        y + (ty - y) * e - swing * 0.6,
        small * (2 - e),
        (1 - e) * bow * 0.03,
        Math.min(1, t * 4)
      );
    }
  }
}
