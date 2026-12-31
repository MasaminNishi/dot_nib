import { formatPoint, toSvgPoint } from '../../engine/units';
import type { GeometryData } from '../../types/document';

/** ベジェ曲線の端点と制御点を結ぶ補助線 */
export function ControlLines({ geometry }: { geometry: GeometryData }) {
  if (geometry.kind !== 'quad' && geometry.kind !== 'cubic') return null;
  const { p0, p1 } = geometry;
  const [cp1, cp2] =
    geometry.kind === 'quad' ? [geometry.cp, geometry.cp] : [geometry.cp1, geometry.cp2];
  const [a, b, c, d] = [p0, cp1, cp2, p1].map((p) => formatPoint(toSvgPoint(p)));
  return (
    <path
      d={`M${a}L${b}M${c}L${d}`}
      fill="none"
      stroke="#e2725b"
      strokeWidth={1.5}
      strokeDasharray="6 5"
      pointerEvents="none"
    />
  );
}
