import { ink } from "../../theme";
import { clamp, Sketch, type Line, type Move } from "../sketch";
import { body, World, type Body } from "../world";

/** Draw the way, and the problem rolls along it until it makes an impact. */
export class Route extends Sketch {
  private world = new World(1250, 0.012, 6);
  private ball: Body | null = null;
  private start = { x: 0, y: 0 };
  private goal = { x: 0, y: 0, w: 0, h: 0 };
  private rolling = false;
  private formed = 0;
  private calm = 0;
  private hit = 0;
  private hitAt = { x: 0, y: 0 };

  protected get thread(): string {
    return "SEEK THE SOLUTION ";
  }
  protected get kept(): boolean {
    return false;
  }

  private get big(): number {
    return clamp(this.w * 0.05, 17, 26);
  }

  protected arrange(): void {
    const { w, h, big } = this;
    this.start = { x: w * 0.22, y: h * 0.3 };
    this.goal = { x: w * 0.74, y: h * 0.8, w: big * 5.2, h: big * 2 };
  }

  protected restart(): void {
    this.hit = 0;
    this.ready();
  }

  private ready(): void {
    this.rolling = false;
    this.calm = 0;
    this.formed = 0;
    this.ball = body(this.start.x, this.start.y, clamp(this.w * 0.034, 13, 18));
    this.world.bodies = [this.ball];
    this.wake();
  }

  protected drawn(line: Line): void {
    if (this.hit > 0 || line.letters.length < 3) return;
    if (this.rolling) this.ready();
    this.rolling = true;
  }

  protected demo(): Move[] {
    const { start, goal, w, h } = this;
    const path: Array<[number, number]> = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      path.push([
        start.x - w * 0.08 + (goal.x - start.x) * 1.02 * t,
        start.y +
          h * 0.07 +
          (goal.y - start.y - h * 0.16) * (t + Math.sin(t * 6.3) * 0.055),
      ]);
    }
    return [{ seconds: 1.5, path }];
  }

  protected play(dt: number): boolean {
    const { ball, goal } = this;
    if (this.hit > 0) {
      const before = this.hit;
      this.hit += dt;
      if (before < 0.55 && this.hit >= 0.55) {
        this.say(
          "WHAT'S ACTUALLY DIFFERENT FOR THE PERSON ON THE OTHER END?",
          this.h * 0.5,
          [this.hitAt]
        );
      }
      return this.hit < 1.4;
    }
    if (!ball) return false;
    if (this.formed < 1) this.formed = Math.min(1, this.formed + dt * 2.6);
    if (!this.rolling) return this.formed < 1;

    const speed = this.world.step(dt, this.lines);
    const dx = Math.max(0, Math.abs(ball.ax - goal.x) - goal.w / 2);
    const dy = Math.max(0, Math.abs(ball.ay - goal.y) - goal.h / 2);
    if (Math.hypot(dx, dy) < ball.r) {
      this.strike(ball);
      return true;
    }
    this.calm = speed < 8 ? this.calm + dt : 0;
    const out = ball.ay > this.h + 40 || ball.ax < -40 || ball.ax > this.w + 40;
    if (out || this.calm > 0.7) {
      if (!out) this.scatter(ball);
      this.ready();
    }
    return true;
  }

  private scatter(ball: Body): void {
    for (const char of "PROBLEMPROBLEM") {
      this.drop(char, ball.ax, ball.ay, Math.random() * 3, 110);
    }
  }

  private strike(ball: Body): void {
    this.hit = 0.001;
    this.hitAt = { x: ball.ax, y: ball.ay };
    this.ripple(ball.ax, ball.ay, 1.7);
    this.scatter(ball);
    this.scatter(ball);
    this.ball = null;
    this.world.bodies = [];
  }

  protected paintUnder(): void {
    const { ctx, start, goal, ball, big, hit } = this;
    const strength = 1 - this.faded * 0.86;
    this.word("PROBLEM", start.x, start.y - this.h * 0.075, big, 0, strength);

    const knock = hit > 0 ? Math.exp(-hit * 4.5) * Math.sin(hit * 34) : 0;
    ctx.globalAlpha = strength;
    ctx.fillStyle = ink();
    ctx.save();
    ctx.translate(goal.x, goal.y + knock * 9);
    ctx.rotate(knock * 0.07);
    ctx.fillRect(-goal.w / 2, -goal.h / 2, goal.w, goal.h);
    ctx.restore();
    Array.from("IMPACT").forEach((char, i) => {
      const own = hit > 0 ? Math.exp(-hit * 3) * Math.sin(hit * 20 - i * 0.7) : 0;
      this.stamp(
        char,
        goal.x + (i - 2.5) * big * 0.7,
        goal.y + knock * 9 - Math.abs(own) * 15,
        big,
        own * 0.3,
        strength,
        true
      );
    });

    if (!ball) return;
    const r = ball.r * (this.formed < 1 ? 0.4 + 0.6 * this.formed : 1);
    ctx.globalAlpha = this.formed;
    ctx.fillStyle = ink();
    ctx.beginPath();
    ctx.arc(ball.ax, ball.ay, r, 0, Math.PI * 2);
    ctx.fill();
    this.stamp("?", ball.ax, ball.ay, r * 1.35, ball.angle, this.formed, true);
  }
}
