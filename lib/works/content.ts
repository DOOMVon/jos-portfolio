import type { StaticImageData } from "next/image";
import threeC from "@/public/works/3C.png";
import adrift from "@/public/works/Adrift.png";
import eatBefore from "@/public/works/EatBefore.png";
import gerex from "@/public/works/GEREX.png";
import hmtc from "@/public/works/HMTC.png";
import ilits from "@/public/works/ILITS.png";
import pi2 from "@/public/works/PI2.png";
import schematics from "@/public/works/SCHEMATICS.png";
import sic from "@/public/works/SIC.png";
import simaos from "@/public/works/SIMAos.png";
import tanggap from "@/public/works/Tanggap.png";
import tetunGo from "@/public/works/TetunGo.png";
import usahain from "@/public/works/Usahain.png";

export interface WorkLink {
  label: string;
  href: string;
}

export interface Project {
  id: string;
  title: string;
  /** The long name, for a title that is an abbreviation. */
  fullTitle?: string;
  line: string;
  role: string;
  years: string;
  /** One checkable result, shown beside the picture. */
  outcome: string;
  problem: string;
  part: string;
  result: string;
  stack: string;
  links: WorkLink[];
  image: StaticImageData;
  imageAlt: string;
}

export interface Activity {
  id: string;
  title: string;
  line: string;
  role: string;
  years: string;
  links: WorkLink[];
  image: StaticImageData;
  imageAlt: string;
}

export const PROJECTS: Project[] = [
  {
    id: "tanggap",
    title: "Tanggap",
    line: "A disaster app that helps people prepare, respond and recover, shaped by advice from a senior rescuer.",
    role: "Founder, business analyst, UX researcher",
    years: "2026 to now",
    outcome: "Semifinalist, UXvidia 2026",
    problem:
      "In an emergency, people are often unsure which service to call. A senior rescuer told us that, and also that our first design was missing something: it helped people report a disaster, but not prepare for one.",
    part: "I founded the project and lead its research and business side. We ran three rounds: an expert review, usability tests with people at home, and a session with a rescuer who has 18 years in the field. They changed the app: SOS now sends a signal by itself, “I’m safe” has to be held so nobody taps it by accident, and learning to prepare became part of the core.",
    result:
      "Semifinalist at UXvidia, Arkavidia 11.0. I also pitched it at the Social Innovation Challenge in Singapore. I am now turning the design into a working app.",
    stack: "Figma, Go, Gin, PostgreSQL",
    links: [
      {
        label: "PROTOTYPE",
        href: "https://www.figma.com/proto/CYvDsKIQNG2kPcXTgUSsUN/Tanggap-Prototype?node-id=0-1&t=wWbkXamouw2GTLmT-1",
      },
    ],
    image: tanggap,
    imageAlt: "Tanggap app screens showing earthquake detection and area risk status",
  },
  {
    id: "usahain",
    title: "Usahain",
    line: "One app for people starting their first business: lessons, bookkeeping, and where to sell this weekend.",
    role: "Project manager, UX researcher",
    years: "2025",
    outcome: "Full prototype in one week",
    problem:
      "A first business means handling a catalog, logistics, profit and debts all at once. Tools for that rarely help with the next question: where do I sell, and who do I buy from?",
    part: "I was the project manager and UX researcher. Instead of only handing out tasks, I sorted the work by urgency and cut it into small targets, so nobody had to wait to know what came next. The app pairs short business lessons with daily tools, a map of nearby events to sell at and a list of vendors.",
    result:
      "From concept to a complete clickable prototype in one week, tried by 5 people and reviewed by 2 UI/UX experts.",
    stack: "Figma",
    links: [
      {
        label: "PROTOTYPE",
        href: "https://www.figma.com/proto/yN2seYYpnpjSAFqxCxAXSE/Usaha.in---tutorial-ngisi-skem?page-id=0%3A1&node-id=1-429&p=f&viewport=60%2C137%2C0.05&t=JcjZf8hTfZJoJiEW-1&scaling=scale-down&content-scaling=fixed&starting-point-node-id=1%3A429&show-proto-sidebar=1",
      },
    ],
    image: usahain,
    imageAlt: "Usahain app screens showing sales tracking and business dashboard",
  },
  {
    id: "eatbefore",
    title: "EatBefore",
    line: "Keeps track of the food you buy, and gives it somewhere to go before it is thrown away.",
    role: "Project manager, UX researcher",
    years: "2025 to 2026",
    outcome: "Honorable mention, HoloX 2026",
    problem:
      "In our 2025 survey, 72% of respondents often forgot to check expiry dates, and 81% wanted an app to remind them. A reminder alone does not save the food, though. It also needs somewhere to go.",
    part: "I led the team of three. After our first final in 2025 we went back over the research and rebuilt the idea: a pantry that tracks dates, recipes for what is about to expire, graded resale, and organic recovery for what is left.",
    result:
      "Finalist at Teknovistafest 2025. A year later the rebuilt version earned an honorable mention at HoloX, HOLOGY 9.0. We tested it with 11 people and 2 UI/UX experts.",
    stack: "Figma",
    links: [
      {
        label: "PROTOTYPE",
        href: "https://www.figma.com/proto/r8206d2yLJ7psyqi0nSjLq/UI-UX-Design-24-7?node-id=406-474&t=pgqWQaYOwEk5Q4W4-1",
      },
    ],
    image: eatBefore,
    imageAlt: "EatBefore app screens showing a pantry list and food waste tracker",
  },
  {
    id: "tetungo",
    title: "TetunGo",
    line: "Teaches Tetun Terik to teachers and health workers on the border with Timor-Leste.",
    role: "Backend engineer",
    years: "2026",
    outcome: "9,057 words, 11 student testers",
    problem:
      "Teachers and health workers in Belu and Atambua need Tetun Terik, but the learning resources that exist describe Tetun Dili, a different variety.",
    part: "I built the backend and the language data. The API handles sign-in and a placement quiz, and a pipeline turned a Tetun and English lexicon into 9,057 vocabulary entries. While doing that I found the gap between the two varieties, which changed what the project had to collect.",
    result:
      "The app runs and has been tried by 11 students. My lecturer assigned the project, a collaboration with Dili Institute of Technology in Timor-Leste.",
    stack: "Node.js, Express, Prisma, PostgreSQL, React Native",
    links: [
      { label: "APP CODE", href: "https://github.com/farrasnazhif/tetun-learning-app" },
      { label: "API CODE", href: "https://github.com/DOOMVon/Tetun-Backend" },
    ],
    image: tetunGo,
    imageAlt: "TetunGo app screens showing interactive Tetun language lessons",
  },
  {
    id: "simaos",
    title: "SimaOS",
    line: "Grades incoming fruit and raw material with computer vision, keeping what the best inspectors know.",
    role: "Backend engineer",
    years: "2026",
    outcome: "Live demo, Cyberhack 2026",
    problem:
      "Sima Arome makes natural extracts, and quality starts with judging raw fruit. That judgement lives in the heads of experienced inspectors, and it leaves when they do.",
    part: "I was the backend engineer in a team of four, with two designers and a frontend developer. The system catalogs logistics and grades incoming material batch by batch.",
    result: "A working web demo, built for Cyberhack 2026.",
    stack: "Computer vision, web app",
    links: [
      { label: "DEMO", href: "https://sima-os-sigma.vercel.app/dashboard" },
      { label: "SLIDES", href: "https://www.figma.com/slides/3VhwZrLML831oWLobHUxxY" },
    ],
    image: simaos,
    imageAlt: "SimaOS digital batch intelligence platform dashboard",
  },
  {
    id: "adrift",
    title: "ADRIFT",
    fullTitle: "Academic Dependency Route & Integrated FRS Tracker",
    line: "Turns a whole degree into a skill tree, so students see which course opens the next one.",
    role: "Backend engineer",
    years: "2026",
    outcome: "Public code, RPL lab 2026",
    problem:
      "Informatics students at ITS plan their way through more than 100 courses and 8 lab tracks, where one missed prerequisite can block the next.",
    part: "I built the skill tree and admin modules of the backend. Pick a course and a breadth-first search finds everything that has to come before it. Every course is then marked as completed, available or locked for that student.",
    result:
      "Built with a team for the open recruitment of the software engineering lab. The code is public.",
    stack: "Go, Gin, GORM, PostgreSQL",
    links: [
      { label: "API CODE", href: "https://github.com/Shabrinashsf/ADRIFT-backend" },
    ],
    image: adrift,
    imageAlt: "ADRIFT project title card",
  },
];

export const ACTIVITIES: Activity[] = [
  {
    id: "hmtc",
    title: "HMTC External Affairs",
    line: "Alumni relations for the informatics student association, and the design work around them: magazine, feeds and event visuals.",
    role: "Alumni staff, graphic designer",
    years: "2026",
    links: [{ label: "INSTAGRAM", href: "https://www.instagram.com/hmtc_its/" }],
    image: hmtc,
    imageAlt: "HMTC external affairs publications and magazine layouts",
  },
  {
    id: "gerigi",
    title: "Gerigi X UKM Expo",
    line: "Stage decoration, from the first drawing to the finished build on site.",
    role: "Decoration staff",
    years: "2025",
    links: [],
    image: gerex,
    imageAlt: "Gerigi stage decoration design and the built result on site",
  },
  {
    id: "inilho-its",
    title: "INI LHO ITS X ITS Expo",
    line: "The entrance gate, from construction drawings to the final artwork.",
    role: "Decoration staff",
    years: "2025 to 2026",
    links: [],
    image: ilits,
    imageAlt: "Gate decoration construction drawings and final artwork",
  },
  {
    id: "catholic-community-cup",
    title: "Catholic Community Cup",
    line: "Raised and managed IDR 10 million with a team of 12, and helped design the committee kit and merchandise.",
    role: "Vice head of finance",
    years: "2025 to 2026",
    links: [],
    image: threeC,
    imageAlt: "Catholic Community Cup committee jacket design, front and back",
  },
  {
    id: "sic-2026",
    title: "Social Innovation Challenge, Singapore",
    line: "Four days at Singapore Institute of Technology on social enterprise, ending with a pitch of Tanggap by our team of four from ITS.",
    role: "Delegate for ITS",
    years: "2026",
    links: [],
    image: sic,
    imageAlt: "Social Innovation Challenge 2026 at Singapore Institute of Technology",
  },
  {
    id: "projek-indonesia-2",
    title: "Projek Indonesia #2",
    line: "A week of teaching in Nuca Molas, East Manggarai: drawing, public speaking, science experiments and English.",
    role: "Education team",
    years: "2025",
    links: [],
    image: pi2,
    imageAlt: "Volunteers and schoolchildren in Nuca Molas, East Manggarai",
  },
  {
    id: "schematics-nlc",
    title: "SCHEMATICS NLC",
    line: "Writing logic problems for a national competition, balancing difficulty, clarity and a bit of surprise.",
    role: "Expert logic staff",
    years: "2025 to now",
    links: [],
    image: schematics,
    imageAlt: "SCHEMATICS NLC committee team",
  },
];

const TOTAL = PROJECTS.length + ACTIVITIES.length;
const two = (n: number) => String(n).padStart(2, "0");

/** Shown while the whole list of activities is in view. */
export const COUNTED_LIST = `${two(PROJECTS.length + 1)}-${two(TOTAL)} / ${two(TOTAL)}`;

/** The number of an item across both lists, from 0. */
export const numbered = (index: number): string => two(index + 1);
export const counted = (index: number): string => `${two(index + 1)} / ${two(TOTAL)}`;
