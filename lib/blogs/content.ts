/** Part of a paragraph: plain, a link, or marked. One marked sentence a post is enough. */
export type Passage = string | { text: string; href: string } | { mark: string };
export type Paragraph = string | Passage[];

export interface BlogPost {
  /** Also its address, /blogs/<id>, and the name of its scene in lib/sketch/scenes. */
  id: string;
  title: string;
  date: string;
  category: string;
  excerpt: string;
  /** Above the page to draw on. */
  prompt: string;
  /** What happens there, for people who cannot see it. */
  sketch: string;
  content: Paragraph[];
}

export const POSTS: BlogPost[] = [
  {
    id: "why-i-stopped-entering-competitions",
    prompt: "Give them something to land on.",
    sketch:
      "Certificates and rankings fall and pile up on the line you draw, until it breaks. What is left is a question: is there a real problem underneath it?",
    title: "Why I stopped entering competitions",
    date: "2026",
    category: "NOTES",
    excerpt: "What competitions taught me about building things.",
    content: [
      "I used to sign up for everything. Every competition was another ranking, another certificate, another line on a CV.",
      "Somewhere along the way I noticed what that was doing to the work. I was building for the judges. For the demo, the pitch, the eight minutes in front of a panel. Not for the problem.",
      [
        "I still think competitions are useful. ",
        { text: "Some of my better projects", href: "/#works" },
        " only exist because a deadline forced them into being, and that pressure is hard to reproduce on your own.",
      ],
      [
        "What changed is the reason. ",
        { mark: "Winning isn't enough on its own anymore." },
        " Before I join something now I want to know whether there's a real problem underneath it, whether I'll learn something I'd actually keep, and what happens to the project the day after the presentation.",
      ],
      "Most of them stop there. The ones that don't are the ones I care about.",
    ],
  },
  {
    id: "hear-the-problem",
    prompt: "Draw the way from problem to impact.",
    sketch:
      "A ball drops from the word problem and rolls along the line you draw. When it reaches impact, a question appears: what is actually different for the person on the other end?",
    title: "Hear the problem, seek the solution, make the impact",
    date: "2026",
    category: "NOTES",
    excerpt: "The three things I look for before I start building.",
    content: [
      "Three things, in order. Hear the problem. Seek the solution. Make the impact.",
      "Hearing comes first, and it's the part I used to skip. It's tempting to listen for thirty seconds, recognise a familiar shape, and start sketching screens. Usually that solves the wrong problem.",
      "Seeking is where the engineering lives, turning something messy into a system that holds. It's also the part that can quietly become the whole project.",
      "Impact is the question I keep returning to: what's actually different for the person on the other end? Software can work perfectly and still change nothing.",
      [
        "I don't want to start by asking what I can build. ",
        { mark: "The better question is what's worth building." },
      ],
    ],
  },
  {
    id: "how-important-is-your-knowledge",
    prompt: "Connect all three.",
    sketch:
      "Three words, film, song and conversation. When your lines connect them, their letters become the word idea.",
    title: "How important is your knowledge?",
    date: "2026",
    category: "NOTES",
    excerpt:
      "Your next good idea might come from somewhere completely unrelated to your work.",
    content: [
      "For a long time I treated learning as a technical category. Frameworks, languages, documentation, papers. Things with a clear return.",
      "Those still matter. But the ideas I end up using rarely arrive from there.",
      "A film changes how I think about pacing something. A song puts me in the right state to see a problem differently. A conversation with someone who has never written code exposes an assumption I didn't know I was making. Meeting people outside the field mostly changes the questions I ask, which turns out to matter more than the answers I already had.",
      "The idea itself might be mine. What triggered it usually isn't, and it usually came from somewhere unrelated.",
      [
        "Knowledge isn't only what you know. ",
        { mark: "It changes what you're able to notice." },
      ],
    ],
  },
  {
    id: "keep-moving",
    prompt: "Draw a way across.",
    sketch:
      "Someone runs along the ground and stops at a gap. Draw a line and they run along it.",
    title: "Keep Moving",
    date: "2026",
    category: "NOTES",
    excerpt:
      "Programming keeps my brain moving. That doesn't mean my body should stay still.",
    content: [
      "The stereotype about programmers sitting still all day exists for a reason, and I have been that reason.",
      "Programming is strange in that it keeps my brain fully occupied while my body does almost nothing. Hours pass. I solve something genuinely hard and move about four metres.",
      [
        "So ",
        { mark: "I made movement deliberate instead of accidental." },
        " Gym around five times a week, at least six thousand steps a day, getting up from the desk even when the problem is right there and I'm close.",
      ],
      "The step count is the useful one. It's low enough that I can't really excuse missing it, which is the point.",
      "I spend most of my time building software that's supposed to hold up over time. It seemed reasonable to apply the same standard to the person building it.",
    ],
  },
  {
    id: "ai-for-work",
    prompt: "Cross out the wrong answer.",
    sketch:
      "A confident answer types itself: everything, more features, more screens. Rub it out and the letters become: deciding what is worth making is still on us.",
    title: "AI for work",
    date: "2026",
    category: "NOTES",
    excerpt:
      "AI doesn't make programmers useless. It changes what being good at the job means.",
    content: [
      "I use AI most days. Unfamiliar APIs, explaining something I half understand, finding the mistake I've stared past for an hour, getting a rough idea into a shape I can work with.",
      "What I don't want is for it to take over the part that should stay mine.",
      "The things I pay more attention to now: understanding the actual problem, designing how the system fits together, reasoning about trade-offs, and telling when a confident-looking answer is wrong. That last one matters more than I expected.",
      "Competitive programming and writing code quickly still matter, partly for those same reasons. I just don't think raw coding ability is the whole definition anymore.",
      [
        "AI is very good at generating things. ",
        { mark: "Deciding what's worth making is still on us." },
      ],
    ],
  },
];

export type Page =
  | { kind: "intro"; id: string }
  | { kind: "contents"; id: string }
  | { kind: "post"; id: string; post: BlogPost; number: string }
  | { kind: "sketch"; id: string; post: BlogPost };

export const numbered = (index: number) => String(index + 1).padStart(2, "0");

/** The writing is always on the left, and the page to draw on beside it. */
export const PAGES: Page[] = [
  { kind: "intro", id: "intro" },
  { kind: "contents", id: "contents" },
  ...POSTS.flatMap((post, i): Page[] => [
    { kind: "post", id: post.id, post, number: numbered(i) },
    { kind: "sketch", id: `${post.id}/sketch`, post },
  ]),
];
