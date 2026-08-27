"use client";

import { useScramble } from "@/lib/scramble";

const ITEMS = [
  { label: "HOME", href: "/", current: true },
  { label: "MALVIN", href: "/malvin", current: false },
  { label: "WORKS", href: "/works", current: false },
  { label: "BLOGS", href: "/blogs", current: false },
  { label: "CONTACT", href: "/contact", current: false },
] as const;

function NavItem({
  label,
  href,
  current,
}: {
  label: string;
  href: string;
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
      // Routes do not exist yet. Part 1 is the landing page only, so the
      // links are inert rather than dead ends.
      onClick={(e) => e.preventDefault()}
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
