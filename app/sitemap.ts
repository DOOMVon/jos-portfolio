import type { MetadataRoute } from "next";
import { POSTS } from "@/lib/blogs/content";

const SITE = "https://jos-portfolio.vercel.app";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: SITE }, ...POSTS.map(({ id }) => ({ url: `${SITE}/blogs/${id}` }))];
}
