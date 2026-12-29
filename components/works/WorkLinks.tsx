import type { WorkLink } from "@/lib/works/content";

export function WorkLinks({ links, about }: { links: WorkLink[]; about: string }) {
  if (links.length === 0) return null;
  return (
    <ul className="links">
      {links.map(({ label, href }) => (
        <li key={href}>
          <a
            className="links__item"
            href={href}
            target="_blank"
            rel="noreferrer noopener"
            aria-label={`${label}, ${about}, opens in a new tab`}
          >
            <span>{label}</span>
            <span aria-hidden="true">&#8599;</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
