import Image from "next/image";
import type { Ref } from "react";
import portrait from "@/public/portrait.jpg";

export function PhotoBlock({ ref }: { ref: Ref<HTMLElement> }) {
  return (
    <figure ref={ref} className="block block--photo">
      <Image
        src={portrait}
        alt="Malvin Jonathan"
        className="block__photo"
        sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 30vw"
        draggable={false}
        data-keepsake="portrait"
      />
    </figure>
  );
}
