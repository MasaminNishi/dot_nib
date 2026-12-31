import { memo } from 'react';
import { UNIT_SCALE } from '../../engine/units';
import type { GridConfig } from '../../types/document';

const range = (n: number) => Array.from({ length: n + 1 }, (_, i) => i);

export const GridOverlay = memo(function GridOverlay({ grid }: { grid: GridConfig }) {
  const { cols, rows, showDots, showRuledLines } = grid;
  return (
    <g pointerEvents="none">
      {showRuledLines &&
        range(rows).map((y) => (
          <line
            key={y}
            x1={0}
            x2={cols * UNIT_SCALE}
            y1={y * UNIT_SCALE}
            y2={y * UNIT_SCALE}
            stroke="#a9b8cc"
            strokeOpacity={0.5}
            strokeWidth={1}
          />
        ))}
      {showDots &&
        range(rows).flatMap((y) =>
          range(cols).map((x) => (
            <circle
              key={`${x},${y}`}
              cx={x * UNIT_SCALE}
              cy={y * UNIT_SCALE}
              r={2.5}
              fill="#7f93ad"
            />
          )),
        )}
    </g>
  );
});
