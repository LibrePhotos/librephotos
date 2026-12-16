import { useMemo, type SyntheticEvent } from "react";
import { placeBlock, VIEW_WIDTH, type LiveTextBlock } from "./placeText";

const keepGesture = (e: SyntheticEvent) => e.stopPropagation();

export function LiveText({ blocks, aspectRatio }: { blocks: readonly LiveTextBlock[]; aspectRatio: number }) {
  const viewHeight = VIEW_WIDTH * aspectRatio;
  const placed = useMemo(() => blocks.flatMap(block => placeBlock(block, viewHeight) ?? []), [blocks, viewHeight]);
  if (placed.length === 0 || !(viewHeight > 0)) return null;
  return (
    <svg
      className="live-text"
      viewBox={`0 0 ${VIEW_WIDTH} ${viewHeight}`}
      preserveAspectRatio="none"
      data-testid="live-text"
      onPointerDown={keepGesture}
      onDoubleClick={keepGesture}
    >
      {placed.map(block => (
        <g key={`${block.x},${block.y},${block.text}`} transform={`translate(${block.x} ${block.y}) rotate(${block.angle})`}>
          <rect width={block.width} height={block.height} rx={Math.min(block.height * 0.2, 8)} strokeWidth={0.5} />
          <text
            x={block.width / 2}
            y={block.height / 2}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={block.height * 0.8}
            textLength={block.width * 0.95}
            lengthAdjust="spacingAndGlyphs"
          >
            {block.text}
          </text>
        </g>
      ))}
    </svg>
  );
}
