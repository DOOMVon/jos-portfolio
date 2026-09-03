"use client";

import { useScramble } from "@/lib/scramble";
import { SOCIALS, type SocialId } from "@/lib/contacts/content";

/**
 * Contact links.
 *
 * Set as an editorial list, not buttons: a hairline per row, the platform in
 * the utility face, the handle in the display face. The scramble is the same
 * one the navigation uses, so hovering here feels like hovering anywhere else
 * on the site.
 *
 * Icons are drawn at the same stroke weight as the site's hairlines and
 * inherit currentColor, so they never become brand-coloured chrome.
 */

function Icon({ id }: { id: SocialId }) {
  const common = {
    width: 16,
    height: 16,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.4,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  if (id === "instagram") {
    return (
      <svg {...common}>
        <rect x="3" y="3" width="18" height="18" rx="4" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.2" cy="6.8" r="0.9" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (id === "linkedin") {
    return (
      <svg {...common}>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M7 10.5V17" />
        <path d="M11 17v-3.6a2.4 2.4 0 0 1 4.8 0V17" />
        <circle cx="7" cy="7.3" r="0.9" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (id === "github") {
    return (
      <svg {...common}>
        <path d="M9 19c-4 1.3-4-2.2-5.6-2.7M15 21v-3.3a2.9 2.9 0 0 0-.8-2.2c2.6-.3 5.4-1.3 5.4-6a4.7 4.7 0 0 0-1.3-3.2 4.3 4.3 0 0 0-.1-3.3s-1-.3-3.3 1.2a11.4 11.4 0 0 0-6 0C6.6 2.7 5.6 3 5.6 3a4.3 4.3 0 0 0-.1 3.3A4.7 4.7 0 0 0 4.2 9.5c0 4.7 2.8 5.7 5.4 6a2.9 2.9 0 0 0-.8 2.2V21" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3.5 6.5 8.5 6 8.5-6" />
    </svg>
  );
}

function SocialRow({ id }: { id: SocialId }) {
  const social = SOCIALS.find((s) => s.id === id)!;
  const { ref, start } = useScramble(social.handle);
  const external = !social.href.startsWith("mailto:");

  return (
    <li className="social">
      <a
        className="social__link"
        href={social.href}
        {...(external ? { target: "_blank", rel: "noreferrer noopener" } : {})}
        onPointerEnter={(e) => {
          if (e.pointerType !== "touch") start();
        }}
      >
        <span className="social__icon">
          <Icon id={id} />
        </span>
        <span className="social__name">{social.name}</span>
        <span className="social__handle" ref={ref as React.RefObject<HTMLSpanElement>}>
          {social.handle}
        </span>
        <span className="social__arrow" aria-hidden="true">
          &#8599;
        </span>
      </a>
    </li>
  );
}

export function SocialLinks() {
  return (
    <ul className="socials">
      {SOCIALS.map((social) => (
        <SocialRow key={social.id} id={social.id} />
      ))}
    </ul>
  );
}
