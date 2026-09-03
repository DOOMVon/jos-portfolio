import { BlogsSection } from "@/components/blogs/BlogsSection";
import { ContactsSection } from "@/components/contacts/ContactsSection";
import { Hero } from "@/components/hero/Hero";
import { IntroSequence } from "@/components/intro/IntroSequence";
import { MalvinSection } from "@/components/malvin/MalvinSection";
import { Nav } from "@/components/nav/Nav";
import { WorksSection } from "@/components/works/WorksSection";

export default function Home() {
  return (
    <IntroSequence
      nav={<Nav />}
      landing={<Hero />}
    >
      <MalvinSection />
      <WorksSection />
      <BlogsSection />
      <ContactsSection />
    </IntroSequence>
  );
}
