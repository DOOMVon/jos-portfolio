"use client";

import { useCallback } from "react";
import { PaperSheet } from "@/components/common/PaperSheet";
import { printedTitle, type Opening } from "./InfoBlock";

export function InfoOverlay({
  opening,
  onClosed,
  reducedMotion,
}: {
  opening: Opening;
  onClosed: () => void;
  reducedMotion: boolean;
}) {
  const { block, card, title } = opening;
  const lettersNow = useCallback(() => printedTitle(card), [card]);
  return (
    <PaperSheet
      label={block.label}
      name={block.title}
      card={card}
      letters={title}
      lettersNow={lettersNow}
      onClosed={onClosed}
      reducedMotion={reducedMotion}
    >
      <div className="overlay__content">
        {block.entries.map((entry, i) => {
          if (entry.kind === "paragraph") {
            return (
              <p className="overlay__body" key={i} data-glyph-target>
                {entry.text}
              </p>
            );
          }
          if (entry.kind === "service") {
            return (
              <div className="service" key={i}>
                <span className="service__number" data-glyph-target>
                  {entry.number}
                </span>
                <div className="service__content">
                  <h3 className="service__title" data-glyph-target>
                    {entry.title}
                  </h3>
                  <p className="overlay__body" data-glyph-target>
                    {entry.body}
                  </p>
                  {entry.stack ? (
                    <p className="service__stack" data-glyph-target>
                      {entry.stack}
                    </p>
                  ) : null}
                </div>
              </div>
            );
          }
          return (
            <div className="tech" key={i}>
              <span className="tech__category" data-glyph-target>
                {entry.category}
              </span>
              <p className="tech__items" data-glyph-target>
                {entry.items}
              </p>
              {entry.note ? (
                <p className="tech__note" data-glyph-target>
                  {entry.note}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </PaperSheet>
  );
}
