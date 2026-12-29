import type { GlyphSurface } from "../surface";
import { ADVANCE, CardBehaviour, type CardFace } from "./card";
import { Swarm, type Mark } from "./swarm";

/** Tight enough for the frames to join. */
const LINE = 1.3;
const TABLE_AT = 0.04;
const API_AT = 0.5;
const SCREEN_AT = 0.72;
const SWEEP = { from: 1.25, time: 0.7, share: 0.8 };

/** A table, a request and the screen it feeds, taken from Tanggap. */
export class BuildBehaviour extends CardBehaviour {
  private swarm = new Swarm();
  private gauge: Mark[] = [];
  private status: Mark[] = [];

  protected begin(face: CardFace): void {
    this.swarm.begin(this.compose(face), face.lines.flat());
  }

  protected depart(): void {
    this.swarm.depart();
  }

  protected step(s: GlyphSurface, dt: number): boolean {
    if (this.leaving) return false;
    const swept = Math.min(1, Math.max(0, (this.clock - SWEEP.from) / SWEEP.time));
    const lit = this.gauge.length * SWEEP.share * swept * (2 - swept);
    this.gauge.forEach((mark, i) => {
      mark.char = i < lit ? "#" : "·";
      mark.bold = i < lit;
    });
    for (const mark of this.status) mark.alpha = swept > 0.5 ? 1 : 0;
    const quiet = this.swarm.step(
      dt,
      this.clock,
      s.pointerInside ? { x: s.px, y: s.py, reach: 48, push: 16 } : null
    );
    return quiet && swept === 1;
  }

  protected draw(ctx: CanvasRenderingContext2D, out: number): void {
    if (this.face) this.swarm.draw(ctx, this.face.size, this.clock, out);
  }

  private compose({ area, size }: CardFace): Mark[] {
    const advance = size * ADVANCE;
    const line = size * LINE;
    const cols = Math.min(34, Math.floor(area.w / advance));
    const rows = Math.min(18, Math.floor(area.h / line));
    const left = area.x + (area.w - cols * advance) / 2;
    const top = area.y + (area.h - rows * line) / 2;
    const marks: Mark[] = [];
    this.gauge = [];
    this.status = [];

    const print = (
      text: string,
      row: number,
      col: number,
      at: number,
      bold = false
    ) => {
      const from = marks.length;
      [...text].forEach((char, i) => {
        if (char === " ") return;
        marks.push({
          char,
          x: left + (col + i + 0.5) * advance,
          y: top + (row + 0.5) * line,
          at: at + ((col + i) / cols) * 0.22 + row * 0.012,
          alpha: 1,
          bold,
        });
      });
      return marks.slice(from);
    };
    const middle = (text: string, row: number, at: number, bold = false) =>
      print(text, row, Math.round((cols - text.length) / 2), at, bold);
    const frame = (row: number, height: number, at: number, name = "") => {
      print(`┌${name}${"─".repeat(cols - 2 - name.length)}┐`, row, 0, at);
      for (let r = 1; r < height - 1; r++) {
        print("│", row + r, 0, at);
        print("│", row + r, cols - 1, at);
      }
      print(`└${"─".repeat(cols - 2)}┘`, row + height - 1, 0, at);
    };

    const tall = rows >= 13;
    const wide = cols >= 24;
    const records = [
      ["Keputih", "safe"],
      ["Sukolilo", "safe"],
    ].slice(0, tall ? 2 : 1);
    const table = rows - records.length - 2;
    const api = tall ? 3 : 1;
    const screen = table - api;

    frame(table, records.length + 2, TABLE_AT, " areas ");
    records.forEach(([name, risk], i) => {
      if (wide) print(`0${i + 1}`, table + 1 + i, 2, TABLE_AT + 0.12);
      print(name, table + 1 + i, wide ? 7 : 2, TABLE_AT + 0.16);
      print(risk, table + 1 + i, cols - 2 - risk.length, TABLE_AT + 0.2);
    });

    if (tall) {
      middle("│", table - 1, API_AT);
      middle("│", table - 3, API_AT + 0.16);
    }
    middle(
      wide ? "GET /areas  200" : "GET /areas",
      table - (tall ? 2 : 1),
      API_AT + 0.08
    );

    frame(0, screen, SCREEN_AT);
    print("Tanggap", 1, 2, SCREEN_AT + 0.1, true);
    if (wide && screen > 3) print("Surabaya", 1, cols - 10, SCREEN_AT + 0.14);

    const room = (screen - 3) * line;
    const radius = Math.min(room - line * 0.4, cols * advance * 0.38);
    const base = top + (screen - 1.35) * line;
    if (radius < line * 3.6) {
      const row = screen > 4 ? Math.floor(screen / 2) : Math.min(2, screen - 2);
      if (screen > 4) {
        print("area risk", row, 2, SCREEN_AT + 0.18);
        this.gauge = print("·".repeat(cols - 4), row + 1, 2, SCREEN_AT + 0.22);
      }
      this.status = print("SAFE", row, cols - 6, SCREEN_AT + 0.2, true);
      return marks;
    }
    const dots = Math.round((Math.PI * radius) / (advance * 1.15));
    for (let i = 0; i <= dots; i++) {
      const angle = Math.PI * (1 - i / dots);
      const mark: Mark = {
        char: "·",
        x: left + (cols * advance) / 2 + Math.cos(angle) * radius,
        y: base - Math.sin(angle) * radius,
        at: SCREEN_AT + 0.16 + (i / dots) * 0.24,
        alpha: 1,
      };
      this.gauge.push(mark);
      marks.push(mark);
    }
    middle("area risk", screen - 3, SCREEN_AT + 0.2);
    this.status = middle("SAFE", screen - 2, SCREEN_AT + 0.24, true);
    return marks;
  }
}
