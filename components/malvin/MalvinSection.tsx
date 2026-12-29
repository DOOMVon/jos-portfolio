"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { InfoBlock, type Opening } from "./InfoBlock";
import { InfoOverlay } from "./InfoOverlay";
import { PhotoBlock } from "./PhotoBlock";
import { PortraitCanvas, type PortraitHandle } from "./PortraitCanvas";
import { ScrambleText } from "@/components/common/ScrambleText";
import { useMediaQuery, useReducedMotion } from "@/lib/media";
import { BLOCKS, INTRO, WORDS, type Block } from "@/lib/malvin/content";

/** Keep in step with the same query in globals.css. */
const SCENE =
  "(min-width: 1024px) and (min-height: 680px) and (min-aspect-ratio: 1/1) and (prefers-reduced-motion: no-preference) and (scripting: enabled)";

/** Milliseconds a card acts for on screens without a pointer. */
const DEMO = 4400;

export function MalvinSection() {
  const [open, setOpen] = useState<Opening | null>(null);
  const [arrived, setArrived] = useState(false);
  const [settled, setSettled] = useState(false);
  const [demo, setDemo] = useState<Block["id"] | null>(null);
  const reducedMotion = useReducedMotion();
  const scene = useMediaQuery(SCENE);
  const touch = useMediaQuery("(hover: none)");

  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const portraitRef = useRef<PortraitHandle>(null);

  const onArrive = useCallback(() => setArrived(true), []);
  const onSettle = useCallback(() => setSettled(true), []);
  const onClosed = useCallback(() => setOpen(null), []);
  const onPeek = useCallback(
    (id: Block["id"] | null) => portraitRef.current?.peek(id && WORDS[id]),
    []
  );

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  // Without a pointer each card acts once as it comes into view, one at a time.
  useEffect(() => {
    const grid = gridRef.current;
    if (!touch || reducedMotion || !settled || !grid) return;
    const cards = Array.from(grid.querySelectorAll(".block--info"));
    const inView = new Set<Element>();
    const played = new Set<Element>();
    let timer = 0;
    const next = () => {
      window.clearTimeout(timer);
      timer = 0;
      const card = cards.find((el) => inView.has(el) && !played.has(el));
      if (!card) {
        setDemo(null);
        return;
      }
      played.add(card);
      setDemo(BLOCKS[cards.indexOf(card)].id);
      timer = window.setTimeout(next, DEMO);
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (isIntersecting) inView.add(target);
          else inView.delete(target);
        }
        if (!timer) next();
      },
      { threshold: 0.7 }
    );
    cards.forEach((card) => io.observe(card));
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
      setDemo(null);
    };
  }, [touch, reducedMotion, settled]);

  return (
    <section
      className="malvin"
      id="malvin"
      aria-labelledby="malvin-heading"
      ref={sectionRef}
    >
      <div className="malvin__stage" ref={stageRef}>
        <PortraitCanvas
          ref={portraitRef}
          section={sectionRef}
          stage={stageRef}
          card={photoRef}
          scene={scene}
          words={WORDS.self}
          onArrive={onArrive}
          onSettle={onSettle}
        />

        <header className="malvin__head">
          <ScrambleText as="p" className="malvin__greet" text="Hi, im" play={arrived} />
          <ScrambleText
            as="h2"
            id="malvin-heading"
            className="malvin__title"
            text="Malvin Jonathan"
            play={arrived}
          />
          <p className="malvin__intro">{INTRO}</p>
        </header>

        <div
          className="malvin__grid"
          ref={gridRef}
          onFocus={() => portraitRef.current?.settle()}
        >
          {BLOCKS.map((block) => (
            <InfoBlock
              key={block.id}
              block={block}
              reducedMotion={reducedMotion}
              hidden={open?.block.id === block.id}
              play={settled}
              onPeek={onPeek}
              demo={demo === block.id && !open}
              onOpen={setOpen}
            />
          ))}
          <PhotoBlock ref={photoRef} />
        </div>
      </div>

      {open ? (
        <InfoOverlay opening={open} reducedMotion={reducedMotion} onClosed={onClosed} />
      ) : null}
    </section>
  );
}
