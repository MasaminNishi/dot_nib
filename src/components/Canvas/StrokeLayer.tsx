import { memo } from 'react';
import { buildStrokeShape } from '../../engine/nibStroke';
import type { StrokeObject } from '../../types/document';

interface StrokePathProps {
  stroke: Pick<StrokeObject, 'geometry' | 'nib' | 'color'>;
  unitMm: number;
}

export const StrokePath = memo(function StrokePath({ stroke, unitMm }: StrokePathProps) {
  const shape = buildStrokeShape(stroke, unitMm);
  return shape.kind === 'stroke' ? (
    <path
      d={shape.d}
      fill="none"
      stroke={stroke.color}
      strokeWidth={shape.strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ) : (
    <path d={shape.d} fill={stroke.color} fillRule="nonzero" />
  );
});

export function StrokeLayer({ strokes, unitMm }: { strokes: StrokeObject[]; unitMm: number }) {
  return strokes.map((stroke) => <StrokePath key={stroke.id} stroke={stroke} unitMm={unitMm} />);
}
