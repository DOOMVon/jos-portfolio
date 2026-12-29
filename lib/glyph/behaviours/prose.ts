import type { GlyphSurface } from "../surface";
import { ADVANCE, CardBehaviour, type CardFace } from "./card";
import { Swarm, type Mark } from "./swarm";

const LINE = 1.5;
const HOLE = 46;
const STREAM = 0.55;

/** The card fills with sentences that make room for the pointer. */
export class ProseBehaviour extends CardBehaviour {
  private swarm = new Swarm();
  private words: string[];
  private letters: number;
  private hole = 0;
  /** Lines the sentences take when nothing is in the way. */
  private lines = Infinity;
  private holeX = 0;
  private holeY = 0;

  private get whole(): boolean {
    return this.swarm.marks.length === this.letters;
  }

  constructor(text: string) {
    super();
    this.words = text.split(/\s+/);
    this.letters = this.words.join("").length;
  }

  protected begin(face: CardFace): void {
    this.hole = 0;
    const homes = face.lines.flat();
    const { w, h } = face.area;
    const room =
      Math.floor(w / (face.size * ADVANCE)) * Math.floor(h / (face.size * LINE));
    const marks: Mark[] = [];
    for (const word of this.words) {
      if (marks.length + word.length > room) break;
      for (const char of word) marks.push({ char, x: 0, y: 0, at: 0, alpha: 0 });
    }
    marks.forEach((mark, i) => (mark.at = 0.04 + (i / marks.length) * STREAM));
    this.swarm.begin(marks, homes);
    this.lines = Infinity;
    this.lines = this.flow();
    this.flow();
  }

  protected depart(): void {
    this.swarm.depart();
  }

  protected step(s: GlyphSurface, dt: number): boolean {
    if (this.leaving) return false;
    const wanted = s.pointerInside && this.clock > 0.25 ? HOLE : 0;
    const before = this.hole + this.holeX + this.holeY;
    this.hole += (wanted - this.hole) * Math.min(1, dt * 9);
    if (Math.abs(wanted - this.hole) < 0.5) this.hole = wanted;
    if (s.pointerInside) {
      this.holeX = s.px;
      this.holeY = s.py;
    }
    if (before !== this.hole + this.holeX + this.holeY) this.flow();
    return this.swarm.step(dt, this.clock, null) && this.hole === wanted;
  }

  protected draw(ctx: CanvasRenderingContext2D, out: number): void {
    if (this.face) this.swarm.draw(ctx, this.face.size, this.clock, out);
  }

  /** Sets the sentences line by line, on both sides of the pointer. */
  private flow(): number {
    const { face, words } = this;
    if (!face) return 0;
    const { x, y, w, h } = face.area;
    const advance = face.size * ADVANCE;
    const line = face.size * LINE;
    const rows = Math.floor(h / line);
    const top = y + (h - Math.min(rows, this.lines) * line) / 2;
    let taken = 0;
    const { marks } = this.swarm;
    let word = 0;
    let at = 0;

    const fill = (
      from: number,
      to: number,
      cy: number,
      alpha: number,
      full = false
    ) => {
      const room = Math.floor((to - from) / advance);
      const first = word;
      let used = 0;
      let next = at;
      while (word < words.length && next + words[word].length <= marks.length) {
        const need = words[word].length + (used ? 1 : 0);
        if (used + need > room) break;
        used += need;
        next += words[word].length;
        word++;
      }
      const gaps = word - first - 1;
      if (gaps < 0) return;
      const spare = (to - from - used * advance) / Math.max(1, gaps);
      const gap = full && gaps > 0 && spare < advance * 1.6 ? spare : 0;
      let cx = from;
      for (let k = first; k <= first + gaps; k++) {
        for (let c = 0; c < words[k].length; c++, at++) {
          marks[at].x = cx + advance / 2;
          marks[at].y = cy;
          marks[at].alpha = alpha;
          cx += advance;
        }
        cx += advance + gap;
      }
    };

    for (let row = 0; row < rows && at < marks.length; row++) {
      taken = row + 1;
      const cy = top + (row + 0.5) * line;
      // The last lines fade, since the text goes on when the card is opened.
      const alpha = this.whole ? 1 : Math.min(1, (rows - row) * 0.3);
      const dy = cy - this.holeY;
      const half =
        Math.abs(dy) < this.hole ? Math.sqrt(this.hole ** 2 - dy * dy) + advance : 0;
      if (half === 0) {
        fill(x, x + w, cy, alpha, true);
        continue;
      }
      if (this.holeX - half - x > advance * 3) fill(x, this.holeX - half, cy, alpha);
      if (x + w - this.holeX - half > advance * 3)
        fill(this.holeX + half, x + w, cy, alpha);
    }
    for (; at < marks.length; at++) {
      marks[at].x = x + w / 2;
      marks[at].y = y + h;
      marks[at].alpha = 0;
    }
    return taken;
  }
}
