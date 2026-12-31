import { geometryHandles } from '../../engine/editing';
import { centerPath } from '../../engine/nibStroke';
import { toSvgPoint } from '../../engine/units';
import type { StrokeObject } from '../../types/document';
import { ControlLines } from './ControlLines';

/** 選択中の中心パスと、1 本だけ選択しているときの編集ハンドル */
export function SelectionOverlay({ strokes }: { strokes: StrokeObject[] }) {
  const single = strokes.length === 1 ? strokes[0] : undefined;
  return (
    <g data-testid="selection" pointerEvents="none">
      {strokes.map(({ id, geometry }) => (
        <path
          key={id}
          d={centerPath(geometry)}
          fill="none"
          stroke="#e2725b"
          strokeWidth={2.5}
          strokeLinecap="round"
        />
      ))}
      {single && (
        <>
          <ControlLines geometry={single.geometry} />
          {geometryHandles(single.geometry).map(({ key, point }) => {
            const { x, y } = toSvgPoint(point);
            return (
              <circle
                key={key}
                cx={x}
                cy={y}
                r={9}
                fill={key === 'p0' || key === 'p1' ? '#ffffff' : '#fbd9d1'}
                stroke="#e2725b"
                strokeWidth={2.5}
              />
            );
          })}
        </>
      )}
    </g>
  );
}
