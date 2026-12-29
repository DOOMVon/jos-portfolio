export type BlockId = "who" | "what" | "tech";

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
  number: string;
  label: string;
  labelLines: string[];
  /** Shown on the card itself. */
  preview: string[];
  title: string;
  entries: Entry[];
}

export const BLOCKS: Block[] = [
  {
    id: "who",
    number: "01",
    label: "WHO I AM",
    labelLines: ["WHO", "I AM"],
    preview: ["Student engineer", "Product builder", "Public speaker"],
    title: "Who I Am",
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
    preview: ["Full-stack web", "Backend and APIs", "UI/UX design"],
    title: "What I Do",
    entries: [
      {
        kind: "service",
        number: "01",
        title: "Full-Stack Web Development",
        body: "I build web apps end to end, from the database to the interface. I care about clean architecture, consistent APIs, and code that still makes sense six months later.",
        stack: "React/Next.js, Node/Express, Go, PostgreSQL",
      },
      {
        kind: "service",
        number: "02",
        title: "Backend & API Development",
        body: "Database schemas, REST APIs, authentication and third-party integrations: the server side a good frontend can rely on.",
      },
      {
        kind: "service",
        number: "03",
        title: "UI/UX Design & Implementation",
        body: "From wireframe to working components. I don't stop at a Figma mockup. I build the design through to production myself.",
      },
      {
        kind: "service",
        number: "04",
        title: "Product & Technical Planning",
        body: "Turning an idea into a scope a team can build: what comes first, what can wait, and what the timeline realistically looks like.",
      },
    ],
  },
  {
    id: "tech",
    number: "03",
    label: "TECH",
    labelLines: ["TECH"],
    preview: ["React, Next.js", "Node.js, PostgreSQL", "Go, TypeScript"],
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

export const INTRO =
  "I design and build across the full stack, and I care that it holds up after launch.";

const lettersOnly = (text: string) =>
  text
    .toUpperCase()
    .replace(/['\u2019]/g, "")
    .replace(/[^A-Z./]+/g, "\u00b7")
    .replace(/\.(?=\u00b7|$)/g, "");

function wordsOf(entry: Entry): string {
  if (entry.kind === "paragraph") return entry.text;
  if (entry.kind === "service") return `${entry.title} ${entry.body}`;
  return entry.items;
}

/** What the portrait is written with: the same text the cards open. */
export const WORDS = {
  self: `${lettersOnly(`Malvin Jonathan ${INTRO}`)}\u00b7`,
  ...(Object.fromEntries(
    BLOCKS.map((block) => [
      block.id,
      `${lettersOnly(block.entries.map(wordsOf).join(" "))}\u00b7`,
    ])
  ) as Record<BlockId, string>),
};

const listed = (id: BlockId) => BLOCKS.find((block) => block.id === id)?.entries ?? [];

/** What WHO I AM says about itself on the card. */
export const STORY = listed("who").map(wordsOf).join(" ");

/** The blocks of the TECH card. Longer entries are topics, not tools. */
export const NAMES = listed("tech")
  .flatMap((entry) => wordsOf(entry).split(/\s*[·/]\s*/))
  .filter((name) => name.length <= 12);
