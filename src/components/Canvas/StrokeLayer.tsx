import { memo, type CSSProperties } from 'react';
import { buildStrokeShape } from '../../engine/nibStroke';
import { INK_OPACITY } from '../../engine/svgExporter';
import type { StrokeObject } from '../../types/document';

const TRANSLUCENT: CSSProperties = { opacity: INK_OPACITY, mixBlendMode: 'multiply' };

interface StrokePathProps {
  stroke: Pick<StrokeObject, 'geometry' | 'nib' | 'color' | 'inkMode'>;
  unitMm: number;
}

export const StrokePath = memo(function StrokePath({ stroke, unitMm }: StrokePathProps) {
  const shape = buildStrokeShape(stroke, unitMm);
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
});

export function StrokeLayer({ strokes, unitMm }: { strokes: StrokeObject[]; unitMm: number }) {
  return strokes.map((stroke) => <StrokePath key={stroke.id} stroke={stroke} unitMm={unitMm} />);
}
