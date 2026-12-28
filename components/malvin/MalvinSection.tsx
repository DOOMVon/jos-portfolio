"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { InfoBlock } from "./InfoBlock";
import { InfoOverlay } from "./InfoOverlay";
import { PhotoBlock } from "./PhotoBlock";
import { PortraitCanvas, type PortraitHandle } from "./PortraitCanvas";
import { ScrambleText } from "@/components/common/ScrambleText";
import { useMediaQuery, useReducedMotion } from "@/lib/media";
import { BLOCKS, INTRO, WORDS, type Block } from "@/lib/malvin/content";

interface OpenState {
  block: Block;
  rect: DOMRect;
}

/** Keep in step with the same query in globals.css. */
const SCENE =
  "(min-width: 1024px) and (min-height: 680px) and (min-aspect-ratio: 1/1) and (prefers-reduced-motion: no-preference) and (scripting: enabled)";

export function MalvinSection() {
  const [open, setOpen] = useState<OpenState | null>(null);
  const [arrived, setArrived] = useState(false);
  const [settled, setSettled] = useState(false);
  const reducedMotion = useReducedMotion();
  const scene = useMediaQuery(SCENE);

  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLElement>(null);
  const portraitRef = useRef<PortraitHandle>(null);

  const onArrive = useCallback(() => setArrived(true), []);
  const onSettle = useCallback(() => setSettled(true), []);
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

        <div className="malvin__grid" onFocus={() => portraitRef.current?.settle()}>
          {BLOCKS.map((block) => (
            <InfoBlock
              key={block.id}
              block={block}
              reducedMotion={reducedMotion}
              hidden={open?.block.id === block.id}
              play={settled}
              onPeek={onPeek}
              onOpen={(rect) => setOpen({ block, rect })}
            />
          ))}
          <PhotoBlock ref={photoRef} reducedMotion={reducedMotion} />
        </div>
      </div>

      {open ? (
        <InfoOverlay
          block={open.block}
          fromRect={open.rect}
          reducedMotion={reducedMotion}
          onClosed={() => setOpen(null)}
        />
      ) : null}
    </section>
  );
}
