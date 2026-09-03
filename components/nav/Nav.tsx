"use client";

import { useScramble } from "@/lib/scramble";

/**
 * `target` is an on-page anchor. Items without one have no destination yet;
 * they keep their appearance and stay inert rather than leading nowhere.
 */
const ITEMS = [
  { label: "HOME", href: "#top", target: "top", current: true },
  { label: "MALVIN", href: "#malvin", target: "malvin", current: false },
  { label: "WORKS", href: "#works", target: "works", current: false },
  { label: "BLOGS", href: "#blogs", target: "blogs", current: false },
  { label: "CONTACT", href: "#contacts", target: "contacts", current: false },
] as const;

function NavItem({
  label,
  href,
  target,
  current,
}: {
  label: string;
  href: string;
  target: string | null;
  current: boolean;
}) {
  const { ref, start } = useScramble(label);

  return (
    <a
      href={href}
      className="nav__item"
      aria-current={current ? "page" : undefined}
      onPointerEnter={start}
      onFocus={start}
      onClick={(e) => {
        e.preventDefault();
        if (!target) return; // no destination built yet
        if (target === "top") {
          window.scrollTo({ top: 0, behavior: "smooth" });
          return;
        }
        document
          .getElementById(target)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }}
    >
      {/*
        The scramble writes to this span. `data-glyph-target` marks it as a
        landing site for the intro particles.
      */}
      <span ref={ref as React.RefObject<HTMLSpanElement>} data-glyph-target>
        {label}
      </span>
    </a>
  );
}

export function Nav() {
  return (
    <nav className="nav reveal-region" aria-label="Primary">
      {ITEMS.map((item) => (
        <NavItem key={item.label} {...item} />
      ))}
    </nav>
  );
}
