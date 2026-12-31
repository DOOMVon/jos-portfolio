"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { numbered, POSTS, type Page } from "@/lib/blogs/content";
import type { Tool } from "@/lib/sketch/sketch";
import { PostText } from "./PostText";
import { SketchCanvas } from "./SketchCanvas";
import { SketchPage } from "./SketchPage";

/** Whether the writing is longer than the page. */
function useOverflow() {
  const ref = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      setOver(el.scrollHeight > el.clientHeight + 2);
    });
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    return () => observer.disconnect();
  }, []);
  return { ref, over };
}

function PostPage({ page }: { page: Extract<Page, { kind: "post" }> }) {
  const { post, number } = page;
  const { ref, over } = useOverflow();
  return (
    <div className="bpage__content bpage__post" data-content data-over={over}>
      <p className="bpage__meta">
        <span>{number}</span>
        <span>{`${post.date} / ${post.category}`}</span>
      </p>
      <h3 className="bpage__title">{post.title}</h3>
      <hr className="bpage__rule" />
      <div className="bpage__text" ref={ref}>
        <PostText content={post.content} className="bpage__body" />
      </div>
      <Link className="bpage__open" href={`/blogs/${post.id}`} prefetch={false}>
        {over ? "KEEP READING" : "OPEN AS A PAGE"}
      </Link>
    </div>
  );
}

function ContentsPage({ onOpen }: { onOpen: (post: number) => void }) {
  return (
    <div className="bpage__content" data-content>
      <h3 className="bpage__lede">Contents</h3>
      <ol className="contents">
        {POSTS.map((post, i) => (
          <li key={post.id}>
            <Link
              className="contents__row"
              href={`/blogs/${post.id}`}
              prefetch={false}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                onOpen(i);
              }}
            >
              <span className="contents__number">{numbered(i)}</span>
              <span className="contents__title">{post.title}</span>
              <span className="contents__excerpt">{post.excerpt}</span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function BookPage({
  page,
  side,
  near,
  live,
  auto,
  tool,
  touch,
  onTool,
  onOpen,
}: {
  page: Page;
  side: "left" | "right";
  near: boolean;
  live: boolean;
  auto: boolean;
  tool: Tool | null;
  touch: boolean;
  onTool: (tool: Tool | null) => void;
  onOpen: (post: number) => void;
}) {
  const sketch = page.kind === "sketch";
  const [read, setRead] = useState(live);
  if (live && !read) setRead(true);
  return (
    <div
      className={sketch ? "bpage bpage--sketch" : "bpage"}
      data-side={side}
      data-page={page.id}
      data-read={read}
    >
      {sketch ? (
        <SketchPage
          post={page.post}
          near={near}
          live={live}
          auto={auto}
          tool={tool}
          touch={touch}
          onTool={onTool}
        />
      ) : (
        <>
          <div className="bpage__rules" data-rules aria-hidden="true" />
          {page.kind === "intro" ? (
            <div className="bpage__content bpage__intro" data-content>
              <h3 className="bpage__lede">my blogs</h3>
              <p className="bpage__note">
                A running notebook. Entries are added as they are written.
              </p>
              <p className="bpage__note bpage__note--last">
                The pencil works on every page. On the right, what you draw becomes
                real.
              </p>
            </div>
          ) : null}
          {page.kind === "contents" ? <ContentsPage onOpen={onOpen} /> : null}
          {page.kind === "post" ? <PostPage page={page} /> : null}
          <SketchCanvas
            page={page.id}
            near={near && !touch}
            live={live}
            auto={false}
            tool={touch ? null : tool}
          />
        </>
      )}
    </div>
  );
}
