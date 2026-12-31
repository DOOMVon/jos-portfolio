import type { WorkLink } from "@/lib/works/content";
import portrait from "@/public/id-portrait.jpg";

export const SOCIALS: WorkLink[] = [
  { label: "INSTAGRAM", href: "https://www.instagram.com/joweirdthaan/" },
  { label: "LINKEDIN", href: "https://www.linkedin.com/in/malvinjonathan/" },
  { label: "GITHUB", href: "https://github.com/DOOMVon" },
];

/** The first line is written already, so a visitor only has to finish it. */
export const EMAIL = {
  address: "malvinjonathn@gmail.com",
  subject: "A problem worth solving",
  body: "Hi Malvin,\n\nThe problem I want to solve: ",
} as const;

export const ID_CARD = {
  name: "Malvin Jonathan",
  roles: ["Founder", "UI/UX", "Fullstack Dev", "Designer"],
  portrait,
  issued: "2026",
  serial: "MJ-0001",
  /** The serial in Code 128: how wide each bar and each gap is, in turn. */
  bars: "2112141131231121331221321231221231221231221232211221322331112",
  strap: "MALVIN\u2019S PORTO",
} as const;

/** What the sections above have been leading up to. */
export const ENDING = {
  hear: ["HEAR THE", "PROBLEM"],
  seek: ["SEEK THE", "SOLUTION"],
  make: ["MAKE THE", "IMPACT"],
  ask: "Got a problem worth solving? Tell me about it.",
} as const;

/** Set to "" to hide the line. */
export const AVAILABILITY = "Open to internships, remote jobs and freelance work.";
