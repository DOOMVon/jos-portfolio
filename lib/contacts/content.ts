import portrait from "@/public/id-portrait.jpg";

export type SocialId = "instagram" | "linkedin" | "github" | "email";

export interface Social {
  id: SocialId;
  name: string;
  handle: string;
  href: string;
}

export const SOCIALS: Social[] = [
  {
    id: "instagram",
    name: "Instagram",
    handle: "@joweirdthaan",
    href: "https://www.instagram.com/joweirdthaan/",
  },
  {
    id: "linkedin",
    name: "LinkedIn",
    handle: "@malvinjonathan",
    href: "https://www.linkedin.com/in/malvinjonathan/",
  },
  {
    id: "github",
    name: "GitHub",
    handle: "DOOMVon",
    href: "https://github.com/DOOMVon",
  },
  {
    id: "email",
    name: "Email",
    handle: "malvinjonathn@gmail.com",
    href: "mailto:malvinjonathn@gmail.com",
  },
];

export const ID_CARD = {
  name: "Malvin Jonathan",
  roles: ["Founder", "UI/UX", "Fullstack Dev", "Designer"],
  portrait,
  issued: "2026",
  serial: "MJ-0001",
} as const;

/** Set to "" to hide the line. */
export const AVAILABILITY =
  "Open to internships from January 2027. Email me to agree on dates.";
