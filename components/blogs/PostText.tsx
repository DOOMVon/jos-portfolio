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
        : paragraph.map((part) => {
            if (typeof part === "string") return part;
            return "mark" in part ? (
              <mark key={part.mark} className="bpage__mark">
                {part.mark}
              </mark>
            ) : (
              <Link key={part.href} className="bpage__link" href={part.href}>
                {part.text}
              </Link>
            );
          })}
    </p>
  ));
}
