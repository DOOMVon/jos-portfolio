import Image, { type StaticImageData } from "next/image";
import type { ReactNode, Ref } from "react";
import gloss from "@/public/badge/gloss.webp";

const CARD = "(max-width: 767px) 44vw, 240px";
const HOOK = "120px";

/** The parts of a real card, front to back. All pictures are renders of the real thing. */
export function Badge({
  plate,
  hook,
  tone,
  ref,
  children,
  ...handlers
}: {
  plate: StaticImageData;
  hook: StaticImageData;
  tone: "light" | "dark";
  ref: Ref<HTMLDivElement>;
  children: ReactNode;
} & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className="badge" ref={ref} data-tone={tone}>
      {/* The side of the plastic, seen when the card turns, and its shadow. */}
      <div className="badge__back" data-part="back">
        <Image className="badge__plate" src={plate} alt="" sizes={CARD} />
      </div>
      <div className="badge__body" data-part="body" {...handlers}>
        <Image
          className="badge__plate"
          src={plate}
          alt=""
          sizes={CARD}
          draggable={false}
        />
        <div className="badge__print">{children}</div>
        <div className="badge__shine" aria-hidden="true">
          <Image data-part="gloss" src={gloss} alt="" sizes="760px" draggable={false} />
        </div>
      </div>
      <Image
        className="badge__hook"
        data-part="hook"
        src={hook}
        alt=""
        sizes={HOOK}
        draggable={false}
      />
    </div>
  );
}
