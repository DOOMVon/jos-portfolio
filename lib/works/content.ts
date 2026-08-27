/**
 * Works data.
 *
 * The single source for everything the Works section renders. The carousel,
 * the depth maths, the selected state and the detail panel all read from
 * here, so replacing these placeholders with real projects is a content edit
 * and never a layout or interaction change.
 *
 * Every field below is placeholder. Swap the strings and the image paths;
 * nothing in components/works needs to be touched.
 */

export type WorkCategory =
  | "PROJECTS"
  | "ACHIEVEMENT"
  | "ACTIVITY"
  | "CURRENT PROJECTS";

export type WorkTeam = "TEAM" | "SOLO";

export type LinkKind = "PROTOTYPE" | "DOCUMENTATION" | "DOCUMENT";

export interface WorkItem {
  id: string;
  title: string;
  description: string;
  /** Display string, e.g. "2025 — 2026". */
  duration: string;
  category: WorkCategory;
  role: string;
  team: WorkTeam;
  link: { kind: LinkKind; href: string } | null;
  /** Path under /public. */
  image: string;
  /** Alt text. Real content, not decoration, so it stays in the data. */
  imageAlt: string;
}

export const WORKS: WorkItem[] = [
  {
    id: "project-01",
    title: "Project 01",
    description:
      "Placeholder description. Replace with the real summary of what this project does and why it exists.",
    duration: "2025 — 2026",
    category: "PROJECTS",
    role: "Full-stack",
    team: "TEAM",
    link: { kind: "PROTOTYPE", href: "#" },
    image: "/works/01.jpg",
    imageAlt: "Placeholder tile for project 01",
  },
  {
    id: "project-02",
    title: "Project 02",
    description:
      "Placeholder description. Replace with the real summary of what this project does and why it exists.",
    duration: "2025",
    category: "PROJECTS",
    role: "Backend",
    team: "SOLO",
    link: { kind: "DOCUMENTATION", href: "#" },
    image: "/works/02.jpg",
    imageAlt: "Placeholder tile for project 02",
  },
  {
    id: "project-03",
    title: "Project 03",
    description:
      "Placeholder description. Replace with the real summary of what this project does and why it exists.",
    duration: "2024 — 2025",
    category: "PROJECTS",
    role: "UI/UX and frontend",
    team: "TEAM",
    link: { kind: "PROTOTYPE", href: "#" },
    image: "/works/03.jpg",
    imageAlt: "Placeholder tile for project 03",
  },
  {
    id: "achievement-01",
    title: "Achievement 01",
    description:
      "Placeholder description. Replace with the real summary of this achievement and what it involved.",
    duration: "2025",
    category: "ACHIEVEMENT",
    role: "Team lead",
    team: "TEAM",
    link: { kind: "DOCUMENT", href: "#" },
    image: "/works/04.jpg",
    imageAlt: "Placeholder tile for achievement 01",
  },
  {
    id: "activity-01",
    title: "Activity 01",
    description:
      "Placeholder description. Replace with the real summary of this activity and your part in it.",
    duration: "2024 — 2026",
    category: "ACTIVITY",
    role: "Organiser",
    team: "TEAM",
    link: { kind: "DOCUMENT", href: "#" },
    image: "/works/05.jpg",
    imageAlt: "Placeholder tile for activity 01",
  },
  {
    id: "current-01",
    title: "Current Project 01",
    description:
      "Placeholder description. Replace with the real summary of what is being built right now.",
    duration: "2026 — present",
    category: "CURRENT PROJECTS",
    role: "Full-stack",
    team: "SOLO",
    link: { kind: "DOCUMENTATION", href: "#" },
    image: "/works/06.jpg",
    imageAlt: "Placeholder tile for current project 01",
  },
];

/** Suffix shown after a link label. */
export const LINK_LABEL: Record<LinkKind, string> = {
  PROTOTYPE: "PROTOTYPE",
  DOCUMENTATION: "DOCUMENTATION",
  DOCUMENT: "DOCUMENT",
};
