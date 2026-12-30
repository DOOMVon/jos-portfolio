import Link from "next/link";
import type { Paragraph } from "@/lib/blogs/content";

export function PostText({
  content,
  className,
}: {
  content: Paragraph[];
  className: string;
}) {
  return content.map((paragraph, i) => (
    <p className={className} key={i}>
      {typeof paragraph === "string"
        ? paragraph
        : paragraph.map((part) =>
            typeof part === "string" ? (
              part
            ) : (
              <Link key={part.href} className="bpage__link" href={part.href}>
                {part.text}
              </Link>
            )
          )}
    </p>
  ));
}
