/**
 * Works data. The carousel, depth maths, selected state and detail panel all
 * read from here, so editing content never touches layout or interaction.
 */

export type WorkCategory =
  | "PROJECTS"
  | "ACHIEVEMENT"
  | "ACTIVITY"
  | "CURRENT PROJECTS";

export type WorkTeam = "TEAM" | "SOLO";

export type LinkKind = "PROTOTYPE" | "DOCUMENTATION" | "DOCUMENT";

export interface WorkLink {
  kind: LinkKind;
  /** Shown instead of `kind` when one item has two links of the same kind. */
  label?: string;
  href: string;
}

export interface WorkItem {
  id: string;
  title: string;
  description: string;
  duration: string;
  category: WorkCategory;
  role: string;
  team: WorkTeam;
  /**
   * Zero, one or many. A single array rather than a `link` plus a `links`
   * field: two fields for one job leaves the question of which wins when both
   * are set, and the detail panel would have to answer it every render.
   */
  links: WorkLink[];
  image: string;
  imageAlt: string;
}

export const WORKS: WorkItem[] = [
  {
    id: "tanggap",
    title: "Tanggap",
    description:
      "A disaster preparedness and management app designed to help people find what they need before, during, and after a natural disaster.",
    duration: "2026 (UI/UX) — present (App Development)",
    category: "CURRENT PROJECTS",
    role: "Founder, Business Analyst, UI/UX Researcher",
    team: "TEAM",
    links: [
      {
        kind: "PROTOTYPE",
        href: "https://www.figma.com/proto/CYvDsKIQNG2kPcXTgUSsUN/Tanggap-Prototype?node-id=0-1&t=wWbkXamouw2GTLmT-1",
      },
    ],
    image: "/works/Tanggap.png",
    imageAlt: "Tanggap app screens showing earthquake detection and area risk status",
  },
  {
    id: "usahain",
    title: "Usahain",
    description:
      "A business management app for people starting their first business, built around the everyday tasks of running and growing it.",
    duration: "2025",
    category: "PROJECTS",
    role: "Project Manager, UI/UX Researcher",
    team: "TEAM",
    links: [
      {
        kind: "PROTOTYPE",
        href: "https://www.figma.com/proto/yN2seYYpnpjSAFqxCxAXSE/Usaha.in---tutorial-ngisi-skem?page-id=0%3A1&node-id=1-429&p=f&viewport=60%2C137%2C0.05&t=JcjZf8hTfZJoJiEW-1&scaling=scale-down&content-scaling=fixed&starting-point-node-id=1%3A429&show-proto-sidebar=1",
      },
    ],
    image: "/works/Usahain.png",
    imageAlt: "Usahain app screens showing sales tracking and business dashboard",
  },
  {
    id: "eatbefore",
    title: "EatBefore",
    description:
      "A food tracking app that helps users keep track of what they buy, understand their food habits, and reduce waste before food gets thrown away.",
    duration: "2026",
    category: "PROJECTS",
    role: "Project Manager, UI/UX Researcher",
    team: "TEAM",
    links: [
      {
        kind: "PROTOTYPE",
        href: "https://www.figma.com/proto/r8206d2yLJ7psyqi0nSjLq/UI-UX-Design-24-7?node-id=406-474&t=pgqWQaYOwEk5Q4W4-1",
      },
    ],
    image: "/works/EatBefore.png",
    imageAlt: "EatBefore app screens showing a pantry list and food waste tracker",
  },
  {
    id: "tetungo",
    title: "TetunGo",
    description:
      "A language learning app for Tetun Terik, a low-resource language with limited learning materials. Built with Dili Institute of Technology for teachers and medical teams working in border areas, where clear communication matters.",
    duration: "2026",
    category: "CURRENT PROJECTS",
    role: "BackEnd Engineer",
    team: "TEAM",
    links: [
      {
        kind: "DOCUMENTATION",
        label: "APP CODE",
        href: "https://github.com/farrasnazhif/tetun-learning-app",
      },
      {
        kind: "DOCUMENTATION",
        label: "API CODE",
        href: "https://github.com/DOOMVon/Tetun-Backend",
      },
    ],
    image: "/works/TetunGo.png",
    imageAlt: "TetunGo app screens showing interactive Tetun language lessons",
  },
  {
    id: "simaos",
    title: "SimaOS",
    description:
      "A machine learning and computer vision system for industrial operations, built to catalog logistics and grade incoming raw materials.",
    duration: "2026",
    category: "PROJECTS",
    role: "BackEnd Engineer",
    team: "TEAM",
    links: [
      { kind: "PROTOTYPE", href: "https://sima-os-sigma.vercel.app/dashboard" },
      {
        kind: "DOCUMENTATION",
        href: "https://www.figma.com/slides/3VhwZrLML831oWLobHUxxY",
      },
    ],
    image: "/works/SIMAos.png",
    imageAlt: "SimaOS digital batch intelligence platform dashboard",
  },
  {
    id: "adrift",
    title: "ADRIFT — Academic Dependency Route & Integrated FRS Tracker",
    description:
      "A web platform for planning an academic journey through an interactive skill tree, connecting courses and prerequisites into one route.",
    duration: "2026",
    category: "PROJECTS",
    role: "BackEnd Engineer",
    team: "TEAM",
    links: [
      {
        kind: "DOCUMENTATION",
        href: "https://github.com/Shabrinashsf/ADRIFT-backend",
      },
    ],
    image: "/works/Adrift.png",
    imageAlt: "ADRIFT project title card",
  },
  {
    id: "hmtc",
    title: "HMTC — External Affairs",
    description:
      "Worked in external affairs, handling relationships with alumni, companies, and student organizations while designing social media materials for department programs.",
    duration: "2026",
    category: "ACTIVITY",
    role: "Graphic Designer",
    team: "TEAM",
    links: [
      { kind: "DOCUMENTATION", href: "https://www.instagram.com/hmtc_its/" },
    ],
    image: "/works/HMTC.png",
    imageAlt: "HMTC external affairs publications and magazine layouts",
  },
  {
    id: "gerigi",
    title: "Gerigi X UKM Expo 2026",
    description:
      "Designed and executed stage decorations for the event, translating the event's visual identity into a physical space.",
    duration: "2025",
    category: "ACTIVITY",
    role: "Decoration Staff",
    team: "TEAM",
    links: [],
    image: "/works/GEREX.png",
    imageAlt: "Gerigi stage decoration design and the built result on site",
  },
  {
    id: "inilho-its",
    title: "INILHO ITS X ITS EXPO 2026",
    description:
      "Designed and executed gate decorations for the event, helping shape the visual identity from the entrance onward.",
    duration: "2025 — 2026",
    category: "ACTIVITY",
    role: "Decoration Staff",
    team: "TEAM",
    links: [],
    image: "/works/ILITS.png",
    imageAlt: "Gate decoration construction drawings and final artwork",
  },
  {
    id: "catholic-community-cup",
    title: "Catholic Community Cup 2026",
    description:
      "Managed fundraising as part of the finance division while also working on the committee kit and merchandise design.",
    duration: "2025",
    category: "ACTIVITY",
    role: "Vice Head of Finance Division",
    team: "TEAM",
    links: [],
    image: "/works/3C.png",
    imageAlt: "Catholic Community Cup committee jacket design, front and back",
  },
  {
    id: "sic-2026",
    title: "Social Innovation Challenge — Singapore Institute of Technology 2026",
    description:
      "Participated in SIC 2026, exploring social enterprise and impact-driven projects while working with an international group of participants.",
    duration: "2026",
    category: "ACTIVITY",
    role: "Participant",
    team: "SOLO",
    links: [],
    image: "/works/SIC.png",
    imageAlt: "Social Innovation Challenge 2026 at Singapore Institute of Technology",
  },
  {
    id: "projek-indonesia-2",
    title: "Projek Indonesia #2 — Nuca Molas 2025",
    description:
      "Volunteered in a village in East Manggarai, NTT, teaching children from basic classes through hands-on experimental science activities.",
    duration: "2025",
    category: "ACTIVITY",
    role: "Education Team",
    team: "TEAM",
    links: [],
    image: "/works/PI2.png",
    imageAlt: "Volunteers and schoolchildren in Nuca Molas, East Manggarai",
  },
  {
    id: "schematics-nlc",
    title: "SCHEMATICS NLC — ITS",
    description:
      "Created logic problems and competition questions, balancing difficulty, clarity, and creative problem-solving across the competition.",
    duration: "2024 — present",
    category: "ACTIVITY",
    role: "Logic Expert Staff",
    team: "TEAM",
    links: [],
    image: "/works/SCHEMATICS.png",
    imageAlt: "SCHEMATICS NLC committee team",
  },
];

export const LINK_LABEL: Record<LinkKind, string> = {
  PROTOTYPE: "PROTOTYPE",
  DOCUMENTATION: "DOCUMENTATION",
  DOCUMENT: "DOCUMENT",
};
