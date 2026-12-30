import { CHARSET } from "../../glyph/config";
import { ink } from "../../theme";
import { clamp, Sketch, type Line, type Move } from "../sketch";

const ANSWER = [
  "EVERYTHING.",
  "MORE FEATURES,",
  "MORE SCREENS,",
  "MORE OF ALL OF IT.",
  "",
  "CONFIDENCE: 99%",
];
const PER_SECOND = 46;
/** Share that has to go before the rest gives up. */
const ENOUGH = 0.62;

interface Typed {
  char: string;
  x: number;
  y: number;
  at: number;
  gone: boolean;
}

/** A confident wrong answer that you rub out. */
export class Answer extends Sketch {
  private typed: Typed[] = [];
  private age = 0;
  private won = 0;
  private origin: Array<{ x: number; y: number }> = [];

  protected get thread(): string {
    return "";
  }
  protected get dotted(): boolean {
    return true;
  }
  protected get kept(): boolean {
    return false;
  }

  private get big(): number {
    return clamp(this.w * 0.05, 17, 25);
  }

  protected arrange(): void {
    const { w, h, big } = this;
    const step = big * 0.64;
    let count = 0;
    this.typed = ANSWER.flatMap((row, r) =>
      Array.from(row, (char, i) => ({
        char,
        x: w * 0.1 + step / 2 + i * step,
        y: h * 0.4 + r * big * 1.75,
        at: count++ / PER_SECOND + r * 0.1,
        gone: false,
      })).filter(({ char }) => char !== " ")
    );
  }

  protected restart(): void {
    this.age = 0;
    this.won = 0;
    this.origin = [];
    for (const letter of this.typed) letter.gone = false;
  }

  protected demo(): Move[] {
    const { w, h, big } = this;
    const row = (r: number, back: boolean): Array<[number, number]> => {
      const y = h * 0.4 + r * big * 1.75;
      const ends: Array<[number, number]> = [
        [w * 0.08, y],
        [w * (r < 1 ? 0.5 : 0.72), y],
      ];
      return back ? ends.reverse() : ends;
    };
    const path = [...row(0, false), ...row(1, true), ...row(2, false), ...row(3, true)];
    return [
      // Lets it finish typing first.
      {
        seconds: 2.3,
        tool: "eraser",
        path: [
          [w * 0.8, h * 0.3],
          [w * 0.8, h * 0.31],
        ],
      },
      { seconds: 2.1, tool: "eraser", path },
    ];
  }

  protected drawing(_line: Line, x: number, y: number): void {
    this.rubbed(x, y, 13);
  }

  protected drawn(): void {
    // Crossing out works too, but the pencil leaves nothing behind.
    this.breakLines();
  }

  protected rubbed(x: number, y: number, r: number): void {
    if (this.won > 0) return;
    let left = 0;
    for (const letter of this.typed) {
      const shown = this.age > letter.at;
      if (!letter.gone && shown && Math.hypot(letter.x - x, letter.y - y) < r + 5) {
        letter.gone = true;
        this.drop(letter.char, letter.x, letter.y);
        this.origin.push(letter);
      }
      if (!letter.gone) left++;
    }
    const typing = this.age < this.typed[this.typed.length - 1].at;
    if (!typing && left / this.typed.length < 1 - ENOUGH) this.give();
  }

  private give(): void {
    this.won = 0.001;
    for (const letter of this.typed) {
      if (letter.gone) continue;
      letter.gone = true;
      this.drop(letter.char, letter.x, letter.y, 0, 90);
      this.origin.push(letter);
    }
    this.ripple(this.w * 0.45, this.h * 0.52, 1.2);
  }

  protected play(dt: number): boolean {
    this.age += dt;
    if (this.won > 0) {
      const before = this.won;
      this.won += dt;
      if (before < 0.6 && this.won >= 0.6) {
        this.say(
          "DECIDING WHAT'S WORTH MAKING IS STILL ON US.",
          this.h * 0.5,
          this.origin
        );
      }
      return this.won < 0.7;
    }
    return this.age < this.typed[this.typed.length - 1].at + 0.3;
  }

  protected paintUnder(): void {
    const { ctx, big, age, typed } = this;
    this.word(
      "WHAT IS WORTH MAKING?",
      this.w * 0.1 + big * 4.3,
      this.h * 0.3,
      big * 0.64
    );
    let last: Typed | null = null;
    for (const letter of typed) {
      if (age < letter.at) break;
      last = letter;
      if (letter.gone) continue;
      const fresh = age - letter.at < 0.05;
      const char = fresh ? CHARSET[(Math.random() * CHARSET.length) | 0] : letter.char;
      this.stamp(char, letter.x, letter.y, big);
    }
    if (last && !last.gone && this.won === 0) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = ink();
      ctx.fillRect(last.x + big * 0.5, last.y - big * 0.55, big * 0.5, big * 1.05);
    }
  }
}
