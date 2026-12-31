/** Bars and gaps in turn, each as wide as its digit says. */
export function Barcode({ widths, className }: { widths: string; className?: string }) {
  let x = 0;
  let d = "";
  Array.from(widths, Number).forEach((width, i) => {
    if (i % 2 === 0) d += `M${x} 0h${width}v1h-${width}z`;
    x += width;
  });
  return (
    <svg
      className={className}
      viewBox={`0 0 ${x} 1`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <path d={d} fill="currentColor" />
    </svg>
  );
}
