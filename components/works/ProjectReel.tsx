"use client";

import Image from "next/image";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { ScrambleText } from "@/components/common/ScrambleText";
import { PRINT } from "@/lib/glyph/config";
import { isReady, Print } from "@/lib/glyph/print";
import { createLoop } from "@/lib/glyph/ticker";
import { inSight } from "@/lib/media";
import { numbered, PROJECTS } from "@/lib/works/content";
import { PICTURE_SIZES, printedTitle, type Opening } from "./StorySheet";
import { WorkLinks } from "./WorkLinks";

const LAST = PROJECTS.length - 1;

/** Share of each step in which the picture stays whole, at either end. */
const HOLD = 0.2;
/** Milliseconds without scrolling before the letters finish on their own. */
const REST = 140;
/** Changes per second once they do. */
const SPEED = 1.35;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function held(position: number): number {
  const index = Math.floor(position);
  return index + clamp((position - index - HOLD) / (1 - HOLD * 2), 0, 1);
}

export function ProjectReel({
  scene,
  current,
  open,
  onCurrent,
  onOpen,
  children,
}: {
  /** One project at a time on a pinned stage. Otherwise they are simply listed. */
  scene: boolean;
  current: number;
  open: string | null;
  onCurrent: (index: number) => void;
  onOpen: (opening: Opening) => void;
  children: ReactNode;
}) {
  const reelRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const picturesRef = useRef<Array<HTMLDivElement | null>>([]);
  const imagesRef = useRef<Array<HTMLImageElement | null>>([]);
  const printRef = useRef<Print | null>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const reel = reelRef.current;
    if (!reel) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!inSight(entries)) return;
        setNear(true);
        io.disconnect();
      },
      { rootMargin: "60% 0px" }
    );
    io.observe(reel);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const reel = reelRef.current;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const picture = picturesRef.current[0];
    if (!scene || !reel || !stage || !canvas || !picture) return;

    const print = new Print(canvas);
    printRef.current = print;
    let at = -1;
    let shown = -1;
    let scrolled = -1;
    let movedAt = 0;
    let inView = false;

    const read = () => {
      const travel = reel.offsetHeight - stage.offsetHeight;
      if (travel <= 0) return 0;
      return clamp(-reel.getBoundingClientRect().top / travel, 0, 1) * LAST;
    };

    const show = () => {
      const index = clamp(Math.round(at), 0, LAST);
      if (index !== shown) {
        shown = index;
        onCurrent(index);
      }
      const first = Math.floor(at);
      const from = imagesRef.current[first];
      const to = imagesRef.current[first + 1];
      const printing = at !== first && isReady(from) && isReady(to);
      stage.dataset.printing = String(printing);
      if (!printing) {
        print.clear();
        return;
      }
      print.pair(from!, to!);
      print.draw(at - first);
    };

    const loop = createLoop((now, dt) => {
      const position = read();
      if (position !== scrolled) {
        scrolled = position;
        movedAt = now;
      }
      const resting = now - movedAt > REST;
      const target = resting ? Math.round(position) : held(position);
      const gap = target - at;
      const step = Math.max(SPEED, Math.abs(gap) * 7) * dt;
      at = Math.abs(gap) <= step ? target : at + Math.sign(gap) * step;
      show();
      if (resting && at === target) loop.sleep();
    });

    const fit = () => {
      const box = picture.getBoundingClientRect();
      const base = stage.getBoundingClientRect();
      const { bleed } = PRINT;
      const w = picture.clientWidth;
      const h = picture.clientHeight;
      canvas.style.left = `${box.left - base.left + picture.clientLeft - bleed}px`;
      canvas.style.top = `${box.top - base.top + picture.clientTop - bleed}px`;
      canvas.style.width = `${w + bleed * 2}px`;
      canvas.style.height = `${h + bleed * 2}px`;
      print.resize(w, h);
      at = Math.round(read());
      show();
    };
    const observer = new ResizeObserver(fit);
    observer.observe(picture);
    observer.observe(stage);

    const io = new IntersectionObserver((entries) => {
      inView = inSight(entries);
      if (inView) loop.wake();
      else loop.sleep();
    });
    io.observe(reel);
    const wake = () => {
      if (inView) loop.wake();
    };
    window.addEventListener("scroll", wake, { passive: true });
    return () => {
      window.removeEventListener("scroll", wake);
      io.disconnect();
      observer.disconnect();
      loop.sleep();
      print.clear();
      printRef.current = null;
      delete stage.dataset.printing;
    };
  }, [scene, onCurrent]);

  /** Scrolls a project into place when the keyboard reaches it. */
  const bring = useCallback(
    (index: number) => {
      const reel = reelRef.current;
      const stage = stageRef.current;
      if (!scene || index === current || !reel || !stage) return;
      const top = reel.getBoundingClientRect().top + window.scrollY;
      const travel = reel.offsetHeight - stage.offsetHeight;
      window.scrollTo({ top: top + (travel * index) / LAST, behavior: "instant" });
    },
    [scene, current]
  );

  const read = useCallback(
    (index: number) => {
      const picture = picturesRef.current[index];
      if (!picture) return;
      const article = picture.parentElement!;
      onOpen({
        project: PROJECTS[index],
        picture,
        article,
        letters: printedTitle(article, PROJECTS[index].title),
      });
    },
    [onOpen]
  );

  return (
    <div
      className="works__reel"
      ref={reelRef}
      style={{ "--works-count": PROJECTS.length } as CSSProperties}
    >
      <div className="works__stage" ref={stageRef}>
        {children}
        {PROJECTS.map((project, i) => (
          <article
            key={project.id}
            className="work"
            aria-labelledby={`work-${project.id}`}
            data-place={i}
            data-current={i === current}
            data-waiting={!near || i > current + 2}
            data-open={open === project.id}
            onFocus={(event) => {
              if (event.target.matches(":focus-visible")) bring(i);
            }}
          >
            <div
              className="work__picture"
              ref={(node) => {
                picturesRef.current[i] = node;
              }}
              onClick={() => read(i)}
            >
              <Image
                className="work__image"
                ref={(node) => {
                  imagesRef.current[i] = node;
                }}
                src={project.image}
                alt={project.imageAlt}
                sizes={PICTURE_SIZES}
                draggable={false}
                placeholder="blur"
                onLoad={({ currentTarget }) => {
                  if (isReady(currentTarget)) printRef.current?.prepare(currentTarget);
                }}
              />
            </div>

            <div className="work__text">
              <p className="work__number" aria-hidden="true">
                {numbered(i)}
              </p>
              <ScrambleText
                as="h3"
                id={`work-${project.id}`}
                className="work__title"
                text={project.title}
                play={scene && i === current}
              />
              <p className="work__line">{project.line}</p>
              <dl className="work__facts">
                <div>
                  <dt>ROLE</dt>
                  <dd>{project.role}</dd>
                </div>
                <div>
                  <dt>YEAR</dt>
                  <dd>{project.years}</dd>
                </div>
                <div>
                  <dt>RESULT</dt>
                  <dd>{project.outcome}</dd>
                </div>
              </dl>
              <div className="work__actions">
                <button type="button" className="work__open" onClick={() => read(i)}>
                  READ THE STORY
                </button>
                <WorkLinks links={project.links} about={project.title} />
              </div>
            </div>
          </article>
        ))}
        <canvas ref={canvasRef} className="works__print" aria-hidden="true" />
      </div>
    </div>
  );
}
