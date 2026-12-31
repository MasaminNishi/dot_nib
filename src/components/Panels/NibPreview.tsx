import type { GeometryData, NibConfig } from '../../types/document';
import { StrokePath } from '../Canvas/StrokeLayer';

const line = (x0: number, y0: number, x1: number, y1: number): GeometryData => ({
  kind: 'line',
  p0: { x: x0, y: y0 },
  p1: { x: x1, y: y1 },
});

/** ペン先のシルエット（ゼロ長ストローク） */
const DOT = line(0, 0, 0, 0);
/** 縦・横・斜めの試し書き */
const SAMPLES = [line(0, 0, 1, 0), line(1.4, -0.5, 1.4, 0.5), line(1.8, 0.5, 2.8, -0.5), line(3, -0.5, 4, 0.5)];

export function NibPreview({ nib, color, unitMm }: { nib: NibConfig; color: string; unitMm: number }) {
  return (
    <div className="flex h-20 items-center gap-3 rounded-md border border-stone-200 bg-[#FAF9F5] p-2">
      <svg viewBox="-12 -12 24 24" className="h-full shrink-0" role="img" aria-label="ペン先の形">
        <StrokePath stroke={{ geometry: DOT, nib, color, inkMode: 'flat' }} unitMm={unitMm} />
      </svg>
      <svg viewBox="-12 -47 304 94" className="h-full min-w-0 flex-1" role="img" aria-label="試し書き">
        {SAMPLES.map((geometry, i) => (
          <StrokePath key={i} stroke={{ geometry, nib, color, inkMode: 'flat' }} unitMm={unitMm} />
        ))}
      </svg>
    </div>
  );
}
