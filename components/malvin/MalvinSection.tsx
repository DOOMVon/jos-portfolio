"use client";

import { useEffect, useState } from "react";
import { InfoBlock } from "./InfoBlock";
import { InfoOverlay } from "./InfoOverlay";
import { PhotoBlock } from "./PhotoBlock";
import { ScrambleText } from "@/components/common/ScrambleText";
import { BLOCKS, type Block } from "@/lib/malvin/content";

interface OpenState {
  block: Block;
  rect: DOMRect;
}

/**
 * The Malvin section.
 *
 * Four blocks in one editorial row, plus the information overlay. Everything
 * visual is driven by the shared glyph infrastructure, so this section is a
 * consumer of the same material as the landing page rather than a second
 * animation system.
 */
export function MalvinSection() {
  const [open, setOpen] = useState<OpenState | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // An open panel owns the screen; letting the page scroll underneath it
  // would drag the assembled characters out of register with their text.
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <section className="malvin" id="malvin" aria-labelledby="malvin-heading">
      {/* Each line decodes independently on hover. */}
      <header className="malvin__head">
        <ScrambleText as="p" className="malvin__greet" text="Hi, im" />
        <ScrambleText
          as="h2"
          id="malvin-heading"
          className="malvin__title"
          text="Malvin Jonathan"
        />
        <ScrambleText as="p" className="malvin__eyebrow" text="ABOUT ME" />
      </header>

      <div className="malvin__grid">
        {BLOCKS.map((block) => (
          <InfoBlock
            key={block.id}
            block={block}
            reducedMotion={reducedMotion}
            hidden={open?.block.id === block.id}
            onOpen={(rect) => setOpen({ block, rect })}
          />
        ))}
        <PhotoBlock reducedMotion={reducedMotion} />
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
