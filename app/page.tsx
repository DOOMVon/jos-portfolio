import { Hero } from "@/components/hero/Hero";
import { IntroSequence } from "@/components/intro/IntroSequence";
import { Nav } from "@/components/nav/Nav";

/**
 * Part 1 — landing page only.
 *
 * The two-row grid (nav / hero) is the shell every later page will inherit,
 * so Works, Malvin, Blogs and Contact can be added as routes without
 * touching the intro or the glyph engine.
 */
export default function Home() {
  return (
    <IntroSequence>
      <Nav />
      <Hero />
    </IntroSequence>
  );
}
