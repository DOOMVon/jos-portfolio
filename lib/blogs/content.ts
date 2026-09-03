export interface BlogPost {
  id: string;
  title: string;
  date?: string;
  category?: string;
  excerpt?: string;
  content?: string[];
}

export const POSTS: BlogPost[] = [
  {
    id: "post-01",
    title: "Blog Title 01",
    date: "2026",
    category: "ENGINEERING",
    excerpt: "Placeholder introduction for the first entry.",
    content: [
      "Placeholder body text. Replace this with the real entry.",
      "A second paragraph, so the page has something to sit on the rules.",
    ],
  },
  {
    id: "post-02",
    title: "Blog Title 02",
    date: "2026",
    category: "DESIGN",
    excerpt: "Placeholder introduction for the second entry.",
    content: ["Placeholder body text. Replace this with the real entry."],
  },
  {
    id: "post-03",
    title: "Blog Title 03",
    date: "2025",
    category: "PROCESS",
    excerpt: "Placeholder introduction for the third entry.",
    content: ["Placeholder body text. Replace this with the real entry."],
  },
  {
    id: "post-04",
    title: "Blog Title 04",
    date: "2025",
    category: "ENGINEERING",
    excerpt: "Placeholder introduction for the fourth entry.",
    content: ["Placeholder body text. Replace this with the real entry."],
  },
  {
    id: "post-05",
    title: "Blog Title 05",
    date: "2025",
    category: "NOTES",
    excerpt: "Placeholder introduction for the fifth entry.",
    content: ["Placeholder body text. Replace this with the real entry."],
  },
];

export type Page =
  | { kind: "intro"; id: string }
  | { kind: "post"; id: string; post: BlogPost; index: number }
  | { kind: "blank"; id: string };

export function paginate(posts: BlogPost[]): Page[] {
  const pages: Page[] = [{ kind: "intro", id: "intro" }];
  posts.forEach((post, i) => {
    pages.push({ kind: "post", id: post.id, post, index: i });
  });
  if (pages.length % 2 !== 0) {
    pages.push({ kind: "blank", id: "blank-end" });
  }
  return pages;
}

export const PAGES = paginate(POSTS);
export const SPREADS = PAGES.length / 2;
