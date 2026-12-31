import { memo, type CSSProperties } from 'react';
import { buildStrokeShape, type StrokeEnds } from '../../engine/nibStroke';
import { INK_OPACITY } from '../../engine/svgExporter';
import type { StrokeObject } from '../../types/document';

const TRANSLUCENT: CSSProperties = { opacity: INK_OPACITY, mixBlendMode: 'multiply' };

interface StrokePathProps {
  stroke: Pick<StrokeObject, 'geometry' | 'nib' | 'color' | 'inkMode'>;
  unitMm: number;
  ends?: StrokeEnds;
}

export const StrokePath = memo(function StrokePath({ stroke, unitMm, ends }: StrokePathProps) {
  const shape = buildStrokeShape(stroke, unitMm, { ends });
  const style = stroke.inkMode === 'translucent' ? TRANSLUCENT : undefined;
  return shape.kind === 'stroke' ? (
    <path
      style={style}
      d={shape.d}
      fill="none"
      stroke={stroke.color}
      strokeWidth={shape.strokeWidth}
      strokeLinecap={shape.linecap}
      strokeLinejoin="round"
    />
  ) : (
    <path style={style} d={shape.d} fill={stroke.color} fillRule="nonzero" />
  );
}, isSameShape);

/** つなぎ目の計算結果は毎回新しいオブジェクトになるため、中身で比べて不要な再描画を省く */
function isSameShape(a: StrokePathProps, b: StrokePathProps): boolean {
  return (
    a.stroke === b.stroke &&
    a.unitMm === b.unitMm &&
    JSON.stringify(a.ends) === JSON.stringify(b.ends)
  );
}

interface StrokeLayerProps {
  strokes: StrokeObject[];
  unitMm: number;
  /** strokes と同じ順の、端の形 */
  joints: StrokeEnds[];
}

export function StrokeLayer({ strokes, unitMm, joints }: StrokeLayerProps) {
  return strokes.map((stroke, i) => (
    <StrokePath key={stroke.id} stroke={stroke} unitMm={unitMm} ends={joints[i]} />
  ));
}
