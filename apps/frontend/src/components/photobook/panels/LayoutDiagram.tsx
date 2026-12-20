import { memo } from "react";
import type { Layout } from "../layout/layouts";
import type { Size } from "../layout/sizes";
import classes from "./Panels.module.css";

const CORNER = 0.025;

export const LayoutDiagram = memo(function LayoutDiagram({ layout, page }: Readonly<{ layout: Layout; page: Size }>) {
  const corner = Math.min(page.w, page.h) * CORNER;
  return (
    <svg className={classes.diagram} viewBox={`0 0 ${page.w} ${page.h}`} aria-hidden>
      <rect className={classes.diagramPage} x={0} y={0} width={page.w} height={page.h} />
      {layout.frames.map(frame => (
        <rect
          key={`${frame.x}:${frame.y}:${frame.w}:${frame.h}`}
          className={classes.diagramFrame}
          x={frame.x}
          y={frame.y}
          width={frame.w}
          height={frame.h}
          rx={corner}
        />
      ))}
    </svg>
  );
});
