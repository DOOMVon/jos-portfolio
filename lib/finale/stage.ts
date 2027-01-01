import { Badges, type BadgeParts } from "../contacts/badges";
import { savePass, type Visit } from "../contacts/pass";
import { inSight } from "../media";
import { back } from "../theme";
import { Finale, type Parts } from "./finale";
import { Sound } from "./sound";

interface StageParts extends Omit<Parts, "sound"> {
  canvas: HTMLCanvasElement;
  cords: HTMLCanvasElement;
  badges: BadgeParts[];
  photo: () => HTMLCanvasElement | null;
}

interface StageEvents {
  onOpen: (open: boolean) => void;
  onSound: (on: boolean) => void;
  onPhoto: () => void;
}

/** This close to the end of the scroll, in pixels, the page was opened here. */
const ARRIVED = 120;

/** Everything that moves at the end of the page. Downloaded when it comes near. */
export class Stage {
  readonly rack: Badges;
  readonly finale: Finale | null = null;
  private sound: Sound | null = null;
  private io: IntersectionObserver;
  private sizes: ResizeObserver;
  private taken = false;
  private chore = 0;

  constructor(
    private parts: StageParts,
    private events: StageEvents,
    /** Shows it finished, for visitors who asked for less motion. */
    still: boolean,
    /** Someone asked for the links, so they get no show first. */
    direct: boolean
  ) {
    const { section, stage, mark, shaker, cords, badges } = parts;
    this.rack = new Badges(shaker, cords, badges, still);
    if (!still) {
      this.sound = new Sound();
      this.finale = this.build(this.sound);
    }

    const standing = still || direct || mark.getBoundingClientRect().top < ARRIVED;
    let near = false;
    let met = false;
    let stale = true;
    this.io = new IntersectionObserver(
      (entries) => {
        near = inSight(entries);
        if (near && stale) {
          stale = false;
          this.rack.lay();
        }
        if (near && !met) {
          met = true;
          void this.rack.load();
          if (standing) {
            events.onOpen(true);
            this.rack.drop(0.3);
          }
        }
        this.rack.see(near);
        this.finale?.see(near);
      },
      { rootMargin: "60% 0px" }
    );
    this.io.observe(section);
    this.sizes = new ResizeObserver(() => {
      stale = !near;
      if (near) this.rack.lay();
      this.finale?.resize();
      window.clearTimeout(this.chore);
      this.chore = window.setTimeout(this.tidy, 300);
    });
    const row = badges[0]?.place.parentElement;
    for (const box of [mark, stage, row]) if (box) this.sizes.observe(box);
    if (!standing) this.finale?.arm();
    else if (direct) this.finale?.skip();
    this.tidy();
  }

  /** The pictures are made one at a time, long before anyone sees them. */
  private tidy = (): void => {
    if (this.finale?.prepare()) this.chore = window.setTimeout(this.tidy, 90);
  };

  private build(sound: Sound): Finale {
    const { parts, events, rack } = this;
    const finale = new Finale(parts.canvas, { ...parts, sound });
    finale.onOpen = (open, after) => {
      events.onOpen(open);
      if (open) rack.drop(after);
      else rack.lift();
    };
    finale.onBoom = (power, x, y) => rack.blast(x, y, power);
    finale.onTug = (x, y, amount) => rack.tug(x, y, amount);
    finale.onPhoto = this.photograph;
    window.addEventListener("scroll", this.wake, { passive: true });
    if (Sound.wanted()) {
      window.addEventListener("pointerup", this.unmute);
      window.addEventListener("keydown", this.unmute);
    }
    return finale;
  }

  destroy(): void {
    window.clearTimeout(this.chore);
    this.io.disconnect();
    this.sizes.disconnect();
    window.removeEventListener("scroll", this.wake);
    this.deafen();
    this.finale?.destroy();
    this.sound?.destroy();
    this.rack.destroy();
  }

  setSound(on: boolean): void {
    this.deafen();
    this.sound?.set(on);
    this.events.onSound(on);
  }

  /** The visitor pass as a picture. Until the first boom there is no photo on it. */
  save(visit: Omit<Visit, "photo">): Promise<void> {
    return savePass({ ...visit, photo: this.taken ? this.parts.photo() : null });
  }

  wake = (): void => this.finale?.wake();

  /** Browsers want one tap or key per visit, also from someone who chose it before. */
  private unmute = (): void => this.setSound(true);

  private deafen(): void {
    window.removeEventListener("pointerup", this.unmute);
    window.removeEventListener("keydown", this.unmute);
  }

  /** Prints the middle of the explosion on the pass of the visitor. */
  private photograph = (
    from: HTMLCanvasElement,
    x: number,
    y: number,
    dpr: number
  ): void => {
    const photo = this.parts.photo();
    const pen = photo?.getContext("2d");
    if (!photo || !pen) return;
    const w = Math.min(from.width, from.height * 1.5) * 0.92;
    const h = (w * photo.height) / photo.width;
    pen.fillStyle = back();
    pen.fillRect(0, 0, photo.width, photo.height);
    pen.drawImage(
      from,
      x * dpr - w / 2,
      y * dpr - h / 2,
      w,
      h,
      0,
      0,
      photo.width,
      photo.height
    );
    this.taken = true;
    this.events.onPhoto();
  };
}
