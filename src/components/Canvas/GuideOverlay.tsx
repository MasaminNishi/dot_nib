import { UNIT_SCALE } from '../../engine/units';
import type { GridConfig } from '../../types/document';

/** アイコン用の目安（丸く切り抜かれる範囲と、端から 1 マスの余白） */
export function GuideOverlay({ grid }: { grid: GridConfig }) {
  const width = grid.cols * UNIT_SCALE;
  const height = grid.rows * UNIT_SCALE;
  const radius = Math.min(width, height) / 2;
  return (
    <g
      data-testid="guides"
      fill="none"
      stroke="#3f9d78"
      strokeWidth={2}
      strokeDasharray="12 8"
      pointerEvents="none"
    >
      {grid.showCircleGuide && (
        <>
          {/* 切り抜かれて見えなくなる部分を薄く覆う */}
          <path
            d={`M0 0H${width}V${height}H0ZM${width / 2 - radius} ${height / 2}a${radius} ${radius} 0 1 0 ${radius * 2} 0a${radius} ${radius} 0 1 0 ${-radius * 2} 0Z`}
            fill="#3f9d78"
            fillOpacity={0.1}
            fillRule="evenodd"
            stroke="none"
          />
          <circle cx={width / 2} cy={height / 2} r={radius} />
        </>
      )}
      {grid.showMarginGuide && (
        <rect
          x={UNIT_SCALE}
          y={UNIT_SCALE}
          width={width - UNIT_SCALE * 2}
          height={height - UNIT_SCALE * 2}
        />
      )}
    </g>
  );
}
