"use client";

import { useEffect, useRef, useState } from "react";
import type { BlogPost } from "@/lib/blogs/content";
import { inSight, useMediaQuery, useReducedMotion } from "@/lib/media";
import type { Tool } from "@/lib/sketch/sketch";
import { SketchPage } from "./SketchPage";

/** The page to draw on, below a post on its own page. */
export function PostSketch({ post }: { post: BlogPost }) {
  const ref = useRef<HTMLDivElement>(null);
  const touch = useMediaQuery("(hover: none)");
  const reducedMotion = useReducedMotion();
  const [near, setNear] = useState(false);
  const [live, setLive] = useState(false);
  const [tool, setTool] = useState<Tool | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const coming = new IntersectionObserver((entries) => setNear(inSight(entries)), {
      rootMargin: "50% 0px",
    });
    const here = new IntersectionObserver((entries) => setLive(inSight(entries)), {
      threshold: 0.6,
    });
    coming.observe(el);
    here.observe(el);
    return () => {
      coming.disconnect();
      here.disconnect();
    };
  }, []);

  return (
    <div className="post__sketch" ref={ref}>
      <SketchPage
        post={post}
        near={near}
        live={live}
        auto={!reducedMotion}
        tool={tool}
        touch={touch}
        onTool={setTool}
      />
    </div>
  );
}
