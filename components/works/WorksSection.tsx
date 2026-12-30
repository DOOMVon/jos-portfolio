"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ScrambleText } from "@/components/common/ScrambleText";
import { setCount } from "@/lib/header";
import { useMediaQuery, useReducedMotion } from "@/lib/media";
import { COUNTED_LIST, counted } from "@/lib/works/content";
import { ActivityList } from "./ActivityList";
import { ProjectReel, type ReelHandle } from "./ProjectReel";
import { StorySheet, type Opening } from "./StorySheet";

/** Keep in step with the same query in globals.css. */
const SCENE =
  "(((min-width: 1024px) and (min-height: 560px)) or (min-height: 620px)) and (prefers-reduced-motion: no-preference) and (scripting: enabled)";

export function WorksSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const scene = useMediaQuery(SCENE);
  const reducedMotion = useReducedMotion();
  const [current, setCurrent] = useState(0);
  const [inList, setInList] = useState(false);
  const [pointed, setPointed] = useState<number | null>(null);
  const [open, setOpen] = useState<Opening | null>(null);
  const reelRef = useRef<ReelHandle>(null);

  const onOpen = useCallback(
    (index: number) => setOpen(reelRef.current?.opening(index) ?? null),
    []
  );
  const onTurn = useCallback(
    (index: number) => {
      reelRef.current?.bring(index);
      onOpen(index);
    },
    [onOpen]
  );
  const onClosed = useCallback(() => setOpen(null), []);

  // The number in the header belongs to whatever crosses the middle of the window.
  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          const { place } = (target as HTMLElement).dataset;
          setInList(target.classList.contains("acts"));
          if (place) setCurrent(Number(place));
        }
      },
      { rootMargin: "-50% 0px -50% 0px" }
    );
    const marks = section.querySelectorAll(
      scene ? ".works__reel, .acts" : ".work, .acts"
    );
    marks.forEach((mark) => observer.observe(mark));
    return () => observer.disconnect();
  }, [scene]);

  const count = !inList
    ? counted(current)
    : pointed === null
      ? COUNTED_LIST
      : counted(pointed);
  useEffect(() => setCount("works", count), [count]);

  return (
    <section
      className="works"
      id="works"
      aria-labelledby="works-heading"
      ref={sectionRef}
    >
      <ProjectReel
        ref={reelRef}
        scene={scene}
        current={current}
        open={open?.index ?? null}
        onCurrent={setCurrent}
        onOpen={onOpen}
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

      <ActivityList reducedMotion={reducedMotion} onPoint={setPointed} />

      {open ? (
        <StorySheet
          opening={open}
          onTurn={onTurn}
          reducedMotion={reducedMotion}
          onClosed={onClosed}
        />
      ) : null}
    </section>
  );
}
