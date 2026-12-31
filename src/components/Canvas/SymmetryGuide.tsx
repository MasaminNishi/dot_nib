import { toSvgPoint, UNIT_SCALE } from '../../engine/units';
import type { SymmetryMode } from '../../engine/transform';
import type { GridConfig, Point } from '../../types/document';

/** 対称軸の向き（中心からの方向ベクトル） */
const AXES: Record<SymmetryMode, [number, number][]> = {
  none: [],
  'mirror-x': [[0, 1]],
  'mirror-y': [[1, 0]],
  'mirror-xy': [[0, 1], [1, 0]],
  'rotate-4': [],
  'kaleidoscope-8': [[0, 1], [1, 0], [1, 1], [1, -1]],
};

/** 対称軸と中心の表示。用紙の範囲で切り取って使う。 */
export function SymmetryGuide(props: { mode: SymmetryMode; center: Point; grid: GridConfig }) {
  if (props.mode === 'none') return null;
  const { x, y } = toSvgPoint(props.center);
  const reach = (props.grid.cols + props.grid.rows) * UNIT_SCALE;
  return (
    <g data-testid="symmetry" stroke="#5b8def" strokeWidth={1.5} fill="none" pointerEvents="none">
      {AXES[props.mode].map(([dx, dy]) => (
        <line
          key={`${dx},${dy}`}
          x1={x - dx * reach}
          y1={y - dy * reach}
          x2={x + dx * reach}
          y2={y + dy * reach}
          strokeDasharray="10 7"
        />
      ))}
      <circle cx={x} cy={y} r={7} fill="#ffffff" />
    </g>
  );
}
