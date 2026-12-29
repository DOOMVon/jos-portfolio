"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ScrambleText } from "@/components/common/ScrambleText";
import { setCount } from "@/lib/header";
import { useMediaQuery, useReducedMotion } from "@/lib/media";
import { counted } from "@/lib/works/content";
import { ActivityList } from "./ActivityList";
import { ProjectReel } from "./ProjectReel";
import { StorySheet, type Opening } from "./StorySheet";

/** Keep in step with the same query in globals.css. */
const SCENE =
  "(((min-width: 1024px) and (min-height: 560px)) or (min-height: 600px)) and (prefers-reduced-motion: no-preference) and (scripting: enabled)";

export function WorksSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const scene = useMediaQuery(SCENE);
  const reducedMotion = useReducedMotion();
  const [current, setCurrent] = useState(0);
  const [place, setPlace] = useState(0);
  const [open, setOpen] = useState<Opening | null>(null);
  const currentRef = useRef(0);
  /** False once the list has reached the middle of the window. */
  const inReel = useRef(true);

  const onCurrent = useCallback((index: number) => {
    currentRef.current = index;
    setCurrent(index);
    if (inReel.current) setPlace(index);
  }, []);
  const onClosed = useCallback(() => setOpen(null), []);

  // The number in the header belongs to whatever crosses the middle of the window.
  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          const { place: at } = (target as HTMLElement).dataset;
          inReel.current = !at;
          setPlace(at ? Number(at) : currentRef.current);
        }
      },
      { rootMargin: "-50% 0px -50% 0px" }
    );
    const marks = section.querySelectorAll(
      scene ? ".works__reel, .act" : ".work, .act"
    );
    marks.forEach((mark) => observer.observe(mark));
    return () => observer.disconnect();
  }, [scene]);

  const count = counted(place);
  useEffect(() => setCount("works", count), [count]);

  return (
    <section
      className="works"
      id="works"
      aria-labelledby="works-heading"
      ref={sectionRef}
    >
      <ProjectReel
        scene={scene}
        current={current}
        open={open?.project.id ?? null}
        onCurrent={onCurrent}
        onOpen={setOpen}
      >
        <header className="works__head">
          <ScrambleText
            as="h2"
            id="works-heading"
            className="works__title"
            text="Works"
          />
          <ScrambleText as="p" className="works__index" text={count} />
        </header>
      </ProjectReel>

      <ActivityList reducedMotion={reducedMotion} />

      {open ? (
        <StorySheet opening={open} reducedMotion={reducedMotion} onClosed={onClosed} />
      ) : null}
    </section>
  );
}
