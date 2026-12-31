"use client";

import Image from "next/image";
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";
import { ScrambleText } from "@/components/common/ScrambleText";
import { PRINT } from "@/lib/glyph/config";
import { MOTIONS } from "@/lib/glyph/motions";
import { isReady, Print } from "@/lib/glyph/print";
import { createLoop } from "@/lib/glyph/ticker";
import { inSight } from "@/lib/media";
import { numbered, PROJECTS } from "@/lib/works/content";
import { PICTURE_SIZES, printedTitle, type Opening } from "./StorySheet";
import { WorkLinks } from "./WorkLinks";

const LAST = PROJECTS.length - 1;

/** Share of each step in which the picture stays whole, at either end. */
const HOLD = 0.34;
/** Milliseconds every picture gets to itself, however fast the scroll. */
const DWELL = 420;
/** Milliseconds without scrolling before the letters finish on their own. */
const REST = 120;
/** Changes per second, at rest and at most. */
const SPEED = 0.95;
const TOP_SPEED = 2.6;

export interface ReelHandle {
  /** Puts a project on the stage. */
  bring: (index: number) => void;
  /** What a story needs to grow out of a project. */
  opening: (index: number) => Opening | null;
}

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
  ref,
}: {
  /** One project at a time on a pinned stage. Otherwise they are simply listed. */
  scene: boolean;
  current: number;
  open: number | null;
  onCurrent: (index: number) => void;
  onOpen: (index: number) => void;
  children: ReactNode;
  ref: Ref<ReelHandle>;
}) {
  const reelRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const picturesRef = useRef<Array<HTMLDivElement | null>>([]);
  const imagesRef = useRef<Array<HTMLImageElement | null>>([]);
  const printRef = useRef<Print | null>(null);
  const coveredRef = useRef(false);
  useEffect(() => {
    coveredRef.current = open !== null;
  }, [open]);
  const [near, setNear] = useState(false);
  /** The furthest picture asked for ahead of its turn. */
  const [asked, setAsked] = useState(0);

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
    /** The project on the stage, the one it is turning into, and how far along that is. */
    let base = -1;
    let goal = -1;
    let along = 0;
    let shown = -1;
    let scrolled = -1;
    let movedAt = 0;
    let arrivedAt = 0;
    let inView = false;

    const read = () => {
      const travel = reel.offsetHeight - stage.offsetHeight;
      if (travel <= 0) return 0;
      return clamp(-reel.getBoundingClientRect().top / travel, 0, 1) * LAST;
    };

    const show = () => {
      const index = along < 0.5 ? base : goal;
      if (index !== shown) {
        shown = index;
        onCurrent(index);
      }
      const first = Math.min(base, goal);
      const from = imagesRef.current[first];
      const to = imagesRef.current[Math.max(base, goal)];
      const printing = along > 0 && isReady(from) && isReady(to);
      if (String(printing) !== stage.dataset.printing) {
        stage.dataset.printing = String(printing);
        if (!printing) print.clear();
      }
      if (!printing) return;
      print.pair(from!, to!, MOTIONS[PROJECTS[first].id]);
      print.draw(base < goal ? along : 1 - along);
    };

    const loop = createLoop((now, dt) => {
      const position = read();
      if (position !== scrolled) {
        scrolled = position;
        movedAt = now;
      }
      const resting = now - movedAt > REST;
      const wanted = resting ? Math.round(position) : held(position);
      if (coveredRef.current) {
        // Behind a story nobody sees the letters.
        base = goal = Math.round(position);
        along = 0;
      }
      if (along === 0) {
        // Several projects away, it turns into the last one straight away.
        const apart = wanted - base;
        if (now - arrivedAt < DWELL) goal = base;
        else if (Math.abs(apart) > 1.2) goal = Math.round(wanted);
        else goal = base + Math.sign(apart);
      }
      const target = goal === base ? 0 : clamp((wanted - base) / (goal - base), 0, 1);
      const gap = target - along;
      const step = clamp(Math.abs(gap) * 7, SPEED, resting ? SPEED : TOP_SPEED) * dt;
      along = Math.abs(gap) <= step ? target : along + Math.sign(gap) * step;
      if (along === 1) {
        base = goal;
        along = 0;
        arrivedAt = now;
      }
      show();
      if (resting && along === 0 && base === Math.round(position)) loop.sleep();
    });

    const fit = () => {
      const box = picture.getBoundingClientRect();
      const around = stage.getBoundingClientRect();
      const { bleed } = PRINT;
      const w = picture.clientWidth;
      const h = picture.clientHeight;
      canvas.style.left = `${box.left - around.left + picture.clientLeft - bleed}px`;
      canvas.style.top = `${box.top - around.top + picture.clientTop - bleed}px`;
      canvas.style.width = `${w + bleed * 2}px`;
      canvas.style.height = `${h + bleed * 2}px`;
      print.resize(w, h);
      base = goal = Math.round(read());
      along = 0;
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
      if (!reel || !stage) return;
      if (!scene) {
        const article = picturesRef.current[index]?.parentElement;
        article?.scrollIntoView({ block: "center", behavior: "instant" });
        return;
      }
      setAsked((had) => Math.max(had, index));
      const top = reel.getBoundingClientRect().top + window.scrollY;
      const travel = reel.offsetHeight - stage.offsetHeight;
      window.scrollTo({ top: top + (travel * index) / LAST, behavior: "instant" });
    },
    [scene]
  );

  useImperativeHandle(
    ref,
    () => ({
      bring,
      opening: (index) => {
        const picture = picturesRef.current[index];
        const image = imagesRef.current[index];
        if (!picture || !image) return null;
        const article = picture.parentElement!;
        const { title } = PROJECTS[index];
        return {
          index,
          picture,
          image,
          article,
          letters: printedTitle(article, title),
        };
      },
    }),
    [bring]
  );

  const touch = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const image = imagesRef.current[current];
      const box = event.currentTarget;
      if (!scene || !image || event.pointerType === "touch") return;
      if (stageRef.current?.dataset.printing === "true") return;
      const { left, top } = box.getBoundingClientRect();
      printRef.current?.touch(
        image,
        event.clientX - left - box.clientLeft,
        event.clientY - top - box.clientTop
      );
    },
    [scene, current]
  );

  return (
    <div
      className="works__reel"
      ref={reelRef}
      style={{ "--works-count": PROJECTS.length } as CSSProperties}
    >
      <div className="works__stage" ref={stageRef}>
        {children}
        <nav className="works__names" aria-label="Projects">
          {PROJECTS.map(({ id, title }, i) => (
            <button
              key={id}
              type="button"
              className="works__name"
              aria-current={i === current}
              onPointerEnter={() => setAsked((had) => Math.max(had, i))}
              onClick={() => bring(i)}
            >
              {title}
            </button>
          ))}
        </nav>
        {PROJECTS.map((project, i) => (
          <article
            key={project.id}
            className="work"
            aria-labelledby={`work-${project.id}`}
            data-place={i}
            data-current={i === current}
            data-waiting={!near || i > Math.max(current + 2, asked)}
            data-open={open === i}
            onFocus={(event) => {
              if (i !== current && event.target.matches(":focus-visible")) bring(i);
            }}
          >
            <div
              className="work__picture"
              ref={(node) => {
                picturesRef.current[i] = node;
              }}
              onClick={() => onOpen(i)}
              onPointerMove={touch}
              onPointerLeave={() => printRef.current?.release()}
            >
              <Image
                className="work__image"
                ref={(node) => {
                  imagesRef.current[i] = node;
                }}
                src={project.image}
                alt={project.imageAlt}
                sizes={PICTURE_SIZES}
                data-keepsake={project.id}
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
                <button type="button" className="work__open" onClick={() => onOpen(i)}>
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
