import { Sketch } from "../sketch";
import { Answer } from "./answer";
import { Route } from "./route";
import { Shelf } from "./shelf";
import { Threads } from "./threads";
import { Walk } from "./walk";

/** By post. A post without one gets a plain page and a pencil. */
const SCENES: Record<string, new (canvas: HTMLCanvasElement) => Sketch> = {
  "why-i-stopped-entering-competitions": Shelf,
  "hear-the-problem": Route,
  "how-important-is-your-knowledge": Threads,
  "keep-moving": Walk,
  "ai-for-work": Answer,
};

export function createSketch(canvas: HTMLCanvasElement, scene: string | null): Sketch {
  return new ((scene && SCENES[scene]) || Sketch)(canvas);
}
