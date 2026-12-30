"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { PRINT } from "@/lib/glyph/config";
import { Print } from "@/lib/glyph/print";
import { inSight, useMediaQuery } from "@/lib/media";
import { ACTIVITIES, numbered, PROJECTS, type Activity } from "@/lib/works/content";
import { ActivityPreview, type PreviewHandle } from "./ActivityPreview";
import { WorkLinks } from "./WorkLinks";

function ActivityRow({
  activity,
  index,
  reducedMotion,
  onOpen,
}: {
  activity: Activity;
  index: number;
  reducedMotion: boolean;
  onOpen: () => void;
}) {
  const pictureRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const printRef = useRef<Print | null>(null);

  useEffect(() => () => printRef.current?.clear(), []);

  const printPhoto = useCallback(async () => {
    const picture = pictureRef.current;
    const image = imageRef.current;
    const canvas = canvasRef.current;
    if (reducedMotion || !picture || !image || !canvas) return;
    picture.dataset.printing = "true";
    const settle = () => {
      picture.dataset.printing = "false";
    };
    try {
      await image.decode();
    } catch {
      settle();
      return;
    }
    const print = (printRef.current ??= new Print(canvas));
    print.resize(picture.clientWidth, picture.clientHeight);
    print.pair(null, image);
    print.play(PRINT.leaves, 1, 760, settle);
  }, [reducedMotion]);

  return (
    <li>
      <details
        className="act"
        data-place={PROJECTS.length + index}
        onToggle={(event) => {
          if (!event.currentTarget.open) return;
          onOpen();
          void printPhoto();
        }}
      >
        <summary className="act__row">
          <span className="act__number" aria-hidden="true">
            {numbered(PROJECTS.length + index)}
          </span>
          <h4 className="act__title">{activity.title}</h4>
          <span className="act__role">{activity.role}</span>
          <span className="act__years">{activity.years}</span>
          <span className="act__sign" aria-hidden="true" />
        </summary>
        <div className="act__body">
          <div className="act__picture" ref={pictureRef}>
            <Image
              ref={imageRef}
              src={activity.image}
              alt={activity.imageAlt}
              sizes="(max-width: 767px) 92vw, 440px"
            />
            <canvas ref={canvasRef} className="act__print" aria-hidden="true" />
          </div>
          <div className="act__text">
            <p>{activity.line}</p>
            <WorkLinks links={activity.links} about={activity.title} />
          </div>
        </div>
      </details>
    </li>
  );
}

export function ActivityList({
  reducedMotion,
  onPoint,
}: {
  reducedMotion: boolean;
  /** The item under the pointer or the keyboard, by its place in both lists. */
  onPoint: (place: number | null) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<PreviewHandle>(null);
  const hover = useMediaQuery("(hover: hover) and (pointer: fine)");
  const [near, setNear] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    if (!hover || !root) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!inSight(entries)) return;
        setNear(true);
        io.disconnect();
      },
      { rootMargin: "30% 0px" }
    );
    io.observe(root);
    return () => io.disconnect();
  }, [hover]);

  const point = (event: React.PointerEvent) => {
    if (event.pointerType === "touch") return;
    const row = (event.target as Element).closest(".act__row");
    const act = row?.parentElement as HTMLDetailsElement | undefined;
    onPoint(act ? Number(act.dataset.place) : null);
    if (!act || act.open) previewRef.current?.hide();
    else {
      previewRef.current?.show(
        Number(act.dataset.place) - PROJECTS.length,
        event.clientX,
        event.clientY,
        event.currentTarget as HTMLElement
      );
    }
  };

  return (
    <div
      className="acts"
      ref={rootRef}
      onPointerMove={point}
      onPointerLeave={() => {
        onPoint(null);
        previewRef.current?.hide();
      }}
      onFocus={(event) => {
        const act = event.target.closest<HTMLElement>(".act");
        if (act && event.target.matches(":focus-visible")) {
          onPoint(Number(act.dataset.place));
        }
      }}
      onBlur={() => onPoint(null)}
    >
      <h3 className="acts__heading">Activities</h3>
      <ul className="acts__list">
        {ACTIVITIES.map((activity, i) => (
          <ActivityRow
            key={activity.id}
            activity={activity}
            index={i}
            reducedMotion={reducedMotion}
            onOpen={() => previewRef.current?.hide()}
          />
        ))}
      </ul>
      {near ? <ActivityPreview ref={previewRef} reducedMotion={reducedMotion} /> : null}
    </div>
  );
}
