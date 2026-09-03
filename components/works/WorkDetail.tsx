"use client";

import { useEffect, useRef } from "react";
import { useScramble } from "@/lib/scramble";
import type { WorkItem } from "@/lib/works/content";

function Line({
  text,
  className,
  revealKey,
  enabled,
}: {
  text: string;
  className?: string;
  revealKey: string;
  enabled: boolean;
}) {
  const { ref, start } = useScramble(text);

  useEffect(() => {
    if (!enabled) return;
    start();
  }, [revealKey, enabled, start]);

  return (
    <span
      ref={ref as React.RefObject<HTMLSpanElement>}
      className={className}
      onPointerEnter={(event) => {
        if (event.pointerType === "touch" || !enabled) return;
        start();
      }}
    >
      {text}
    </span>
  );
}

export function WorkDetail({
  item,
  open,
  reducedMotion,
}: {
  item: WorkItem;
  open: boolean;
  reducedMotion: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const revealKey = `${item.id}:${open}`;

  return (
    <div
      ref={panelRef}
      className="work-detail"
      data-open={open}
    >
      <p className="work-detail__meta">
        <Line
          text={item.category}
          revealKey={revealKey}
          enabled={open && !reducedMotion}
        />
      </p>

      <h3 className="work-detail__title">
        <Line
          text={item.title}
          revealKey={revealKey}
          enabled={open && !reducedMotion}
        />
      </h3>

      <p className="work-detail__body">{item.description}</p>

      <dl className="work-detail__facts">
        <div>
          <dt>DURATION</dt>
          <dd>
            <Line
              text={item.duration}
              revealKey={revealKey}
              enabled={open && !reducedMotion}
            />
          </dd>
        </div>
        <div>
          <dt>ROLE</dt>
          <dd>
            <Line
              text={item.role}
              revealKey={revealKey}
              enabled={open && !reducedMotion}
            />
          </dd>
        </div>
        <div>
          <dt>TEAM</dt>
          <dd>
            <Line
              text={item.team}
              revealKey={revealKey}
              enabled={open && !reducedMotion}
            />
          </dd>
        </div>
      </dl>

      {item.link ? (
        <a className="work-detail__link" href={item.link.href}>
          <Line
            text={item.link.kind}
            revealKey={revealKey}
            enabled={open && !reducedMotion}
          />
          <span aria-hidden="true"> &#8599;</span>
        </a>
      ) : null}
    </div>
  );
}
