"use client";

import Image from "next/image";
import { useCallback } from "react";
import { PaperSheet } from "@/components/common/PaperSheet";
import type { Spot } from "@/lib/glyph/behaviours/card";
import { printedLetters, spots } from "@/lib/glyph/spots";
import { paper } from "@/lib/theme";
import type { Project } from "@/lib/works/content";
import { WorkLinks } from "./WorkLinks";

/** Used by the stage and the story, so the browser has the same file ready for both. */
export const PICTURE_SIZES = "(max-width: 1023px) 92vw, 800px";

export interface Opening {
  project: Project;
  picture: HTMLElement;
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
  onClosed,
  reducedMotion,
}: {
  opening: Opening;
  onClosed: () => void;
  reducedMotion: boolean;
}) {
  const { project, picture, article, letters } = opening;
  const lettersNow = useCallback(
    () => printedTitle(article, project.title),
    [article, project.title]
  );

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
          <div className="story__picture" data-travel>
            <Image src={project.image} alt="" sizes={PICTURE_SIZES} loading="eager" />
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
      </div>
    </PaperSheet>
  );
}
