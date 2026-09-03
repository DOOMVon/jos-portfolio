import { BlogsSection } from "@/components/blogs/BlogsSection";
import { ContactsSection } from "@/components/contacts/ContactsSection";
import { Hero } from "@/components/hero/Hero";
import { IntroSequence } from "@/components/intro/IntroSequence";
import { MalvinSection } from "@/components/malvin/MalvinSection";
import { Nav } from "@/components/nav/Nav";
import { WorksSection } from "@/components/works/WorksSection";

/**
 * Landing page + Malvin section.
 *
 * The landing viewport keeps its two-row grid (nav / hero). Sections below
 * it scroll in normally; the intro locks scrolling until it resolves so the
 * sequence cannot be skipped past by accident.
 */
export default function Home() {
  return (
    <IntroSequence
      landing={
        <>
          <Nav />
          <Hero />
        </>
      }
    >
      <MalvinSection />
      <WorksSection />
      <BlogsSection />
      <ContactsSection />
    </IntroSequence>
  );
}
