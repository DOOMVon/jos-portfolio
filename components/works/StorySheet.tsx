"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef } from "react";
import { PaperSheet, type SheetHandle } from "@/components/common/PaperSheet";
import type { Spot } from "@/lib/glyph/behaviours/card";
import { PRINT } from "@/lib/glyph/config";
import { MOTIONS } from "@/lib/glyph/motions";
import { isReady, Print } from "@/lib/glyph/print";
import { printedLetters, spots } from "@/lib/glyph/spots";
import { paper } from "@/lib/theme";
import { PROJECTS } from "@/lib/works/content";
import { WorkLinks } from "./WorkLinks";

/** Used by the stage and the story, so the browser has the same file ready for both. */
export const PICTURE_SIZES = "(max-width: 1023px) 92vw, 800px";

export interface Opening {
  /** The project, by its place in the list. */
  index: number;
  picture: HTMLElement;
  image: HTMLImageElement;
  article: HTMLElement;
  letters: Spot[];
}

/** Where a project's title is printed, in the window. */
export function printedTitle(article: HTMLElement, title: string): Spot[] {
  const line = article.querySelector<HTMLElement>(".work__title span");
  return line ? printedLetters(spots(line, title, 0, 0)) : [];
}

export function StorySheet({
  opening,
  onTurn,
  onClosed,
  reducedMotion,
}: {
  opening: Opening;
  onTurn: (index: number) => void;
  onClosed: () => void;
  reducedMotion: boolean;
}) {
  const { index, picture, article, letters } = opening;
  const project = PROJECTS[index];
  const next = (index + 1) % PROJECTS.length;
  const sheetRef = useRef<SheetHandle>(null);
  const pictureRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const printRef = useRef<Print | null>(null);
  const imagesRef = useRef(new Map<number, HTMLImageElement>());
  useEffect(() => () => printRef.current?.clear(), []);

  /** Prints a picture on the paper, out of the one before it if there was one. */
  const printPicture = (to: number, before: number | null) => {
    const box = pictureRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    const settle = () => {
      box.dataset.printing = "false";
      // Reads the page after this one now, not when it is asked for.
      const following = imagesRef.current.get((to + 1) % PROJECTS.length);
      if (isReady(following)) printRef.current?.prepare(following!);
    };
    const image = imagesRef.current.get(to);
    const from = before === null ? null : imagesRef.current.get(before);
    if (reducedMotion || !isReady(image) || (from !== null && !isReady(from))) {
      printRef.current?.clear();
      settle();
      return;
    }
    const print = (printRef.current ??= new Print(canvas, true));
    print.resize(box.clientWidth, box.clientHeight);
    print.pair(from ?? null, image!, from ? MOTIONS[PROJECTS[before!].id] : null);
    box.dataset.printing = "true";
    print.play(from ? 0 : PRINT.leaves, 1, from ? 1050 : 640, settle);
  };

  const lettersNow = useCallback(
    () => printedTitle(article, project.title),
    [article, project.title]
  );

  /** Only the first page is written by the picture on the stage. */
  const burst = useRef(opening.image);

  const chapters = [
    { label: "THE PROBLEM", text: project.problem },
    { label: "MY PART", text: project.part },
    { label: "THE RESULT", text: project.result },
  ];

  const facts = [
    { label: "ROLE", text: project.role },
    { label: "YEAR", text: project.years },
    { label: "BUILT WITH", text: project.stack },
  ];

  return (
    <PaperSheet
      ref={sheetRef}
      wide
      burst={burst.current}
      onBegin={() => printPicture(index, null)}
      label={project.title}
      name={project.title}
      card={picture}
      letters={letters}
      lettersNow={lettersNow}
      lettersFrom={paper()}
      onClosed={onClosed}
      reducedMotion={reducedMotion}
    >
      <div className="story">
        <div className="overlay__content story__text">
          {project.fullTitle ? (
            <p className="story__full" data-glyph-target>
              {project.fullTitle}
            </p>
          ) : null}
          {chapters.map(({ label, text }) => (
            <section key={label} className="story__chapter">
              <h3 className="story__label" data-glyph-target>
                {label}
              </h3>
              <p className="overlay__body" data-glyph-target>
                {text}
              </p>
            </section>
          ))}
        </div>
        <div className="story__aside">
          <div
            className="story__picture"
            ref={pictureRef}
            data-travel
            data-printing="waiting"
          >
            {[index, next].map((i) => (
              <Image
                key={PROJECTS[i].id}
                ref={(node) => {
                  if (node) imagesRef.current.set(i, node);
                }}
                src={PROJECTS[i].image}
                alt=""
                sizes={PICTURE_SIZES}
                loading="eager"
                data-on={i === index}
              />
            ))}
            <canvas ref={canvasRef} className="story__print" aria-hidden="true" />
          </div>
          <div className="overlay__content">
            <dl className="story__facts">
              {facts.map(({ label, text }) => (
                <div key={label}>
                  <dt className="story__label" data-glyph-target>
                    {label}
                  </dt>
                  <dd data-glyph-target>{text}</dd>
                </div>
              ))}
            </dl>
            <WorkLinks links={project.links} about={project.title} />
          </div>
        </div>
        <button
          type="button"
          className="overlay__content story__next"
          onClick={() =>
            sheetRef.current?.turn(() => {
              onTurn(next);
              printPicture(next, index);
            })
          }
        >
          <span className="story__label" data-glyph-target>
            NEXT PROJECT
          </span>
          <span className="story__next-title" data-glyph-target>
            {PROJECTS[next].title}
          </span>
        </button>
      </div>
    </PaperSheet>
  );
}
