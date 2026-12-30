"use client";

import { useRef } from "react";
import type { BlogPost } from "@/lib/blogs/content";
import type { Tool } from "@/lib/sketch/sketch";
import { SketchCanvas, type SketchHandle } from "./SketchCanvas";

const TOOLS: Array<{ tool: Tool; label: string }> = [
  { tool: "pencil", label: "PENCIL" },
  { tool: "eraser", label: "ERASER" },
];

/** The page beside a post, where drawing changes what happens. */
export function SketchPage({
  post,
  near,
  live,
  auto,
  tool,
  touch,
  onTool,
}: {
  post: BlogPost;
  near: boolean;
  live: boolean;
  auto: boolean;
  tool: Tool | null;
  /** Without a mouse a tool can be put down, to scroll again. */
  touch: boolean;
  onTool: (tool: Tool | null) => void;
}) {
  const sketchRef = useRef<SketchHandle>(null);
  const chosen = tool ?? (touch ? null : "pencil");

  return (
    <>
      <SketchCanvas
        ref={sketchRef}
        page={`${post.id}/sketch`}
        scene={post.id}
        label={post.sketch}
        near={near}
        live={live}
        auto={auto}
        tool={chosen}
      />
      <p className="bpage__prompt">{post.prompt}</p>
      <div className="tools" role="group" aria-label="Drawing">
        {TOOLS.map(({ tool: each, label }) => (
          <button
            key={each}
            type="button"
            className="tools__item"
            aria-pressed={chosen === each}
            onClick={() => onTool(touch && chosen === each ? null : each)}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className="tools__item"
          onClick={() => sketchRef.current?.clear()}
        >
          CLEAR
        </button>
        <button
          type="button"
          className="tools__item tools__item--last"
          onClick={() => sketchRef.current?.show()}
        >
          SHOW ME
        </button>
      </div>
    </>
  );
}
