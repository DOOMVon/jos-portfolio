/**
 * Malvin section copy.
 *
 * Held here rather than inline in components so the wording is editable
 * without touching layout or interaction code.
 *
 * Two corrections applied as approved: "systems that make an impact and also
 * hold up after launch" in DESC, and the TECH note rendered in English.
 */

export type BlockId = "desc" | "what" | "tech";

export interface Paragraph {
  kind: "paragraph";
  text: string;
}

export interface Service {
  kind: "service";
  number: string;
  title: string;
  body: string;
  stack?: string;
}

export interface TechGroup {
  kind: "tech";
  category: string;
  items: string;
  note?: string;
}

export type Entry = Paragraph | Service | TechGroup;

export interface Block {
  id: BlockId;
  /** Card index shown as a small registration mark. */
  number: string;
  label: string;
  /**
   * The label as authored lines. Explicit rather than relying on CSS to wrap:
   * the canvas repaints the label to invert it under the wave, and it can
   * only line up with the DOM if both agree on where the breaks are.
   */
  labelLines: string[];
  /** Shown under the label in the block's resting state. */
  hint: string;
  title: string;
  entries: Entry[];
}

export const BLOCKS: Block[] = [
  {
    id: "desc",
    number: "01",
    label: "DESC",
    labelLines: ["DESC"],
    hint: "Who I am",
    title: "Description",
    entries: [
      {
        kind: "paragraph",
        text: "I'm an Informatics Engineering student with a focus on software engineering. I work across the full stack, designing APIs, UI/UX and data models on one side and building the interfaces people actually touch on the other. I care about systems that make an impact and also hold up after launch, not just demos that survive one presentation.",
      },
      {
        kind: "paragraph",
        text: "I'm still learning, and that's the point. Every project leaves me with something I didn't know before, and the next one is where I use it.",
      },
      {
        kind: "paragraph",
        text: "Beyond engineering, I'm drawn to entrepreneurship, turning technical work into something with real users and a reason to exist. I also enjoy public speaking, whether that's pitching an idea or explaining a system to people who don't write code.",
      },
    ],
  },
  {
    id: "what",
    number: "02",
    label: "WHAT I DO",
    labelLines: ["WHAT", "I DO"],
    hint: "Services",
    title: "What I Do",
    entries: [
      {
        kind: "service",
        number: "01",
        title: "Full-Stack Web Development",
        body: "Building web applications end to end, from database to interface. Focused on clean architecture, consistent APIs, and code that still makes sense six months later.",
        stack: "React/Next.js, Node/Express, Go, PostgreSQL",
      },
      {
        kind: "service",
        number: "02",
        title: "Backend & API Development",
        body: "Database schema design, REST APIs, authentication, and third-party integrations. For teams that already have a frontend but need a solid server foundation underneath it.",
      },
      {
        kind: "service",
        number: "03",
        title: "UI/UX Design & Implementation",
        body: "From wireframe to working components. Not just a Figma mockup handed off to someone else, but design I build through to production myself.",
      },
      {
        kind: "service",
        number: "04",
        title: "Product & Technical Consultation",
        body: "Translating ideas into a technical scope that actually holds. What to build first, what can wait, and what the timeline realistically looks like.",
      },
    ],
  },
  {
    id: "tech",
    number: "03",
    label: "TECH",
    labelLines: ["TECH"],
    hint: "Stack",
    title: "Tech",
    entries: [
      {
        kind: "tech",
        category: "Core",
        items: "React · Next.js · Node.js/Express · PostgreSQL · Tailwind CSS",
        note: "Used across most of my projects",
      },
      {
        kind: "tech",
        category: "Working",
        items: "Go/Gin · TypeScript · Figma · Git",
      },
      {
        kind: "tech",
        category: "Exploring",
        items: "Python · OpenCV · ROS2 · Docker · System design at scale",
      },
    ],
  },
];
