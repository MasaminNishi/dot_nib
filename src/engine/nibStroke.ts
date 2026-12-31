import type { CMNibConfig, NibConfig, Point, StrokeObject } from '../types/document';
import { convexHull } from './geometry';
import { formatNumber, formatPoint, mmToSvg, toSvgPoint } from './units';

/** 描画に必要な <path> の属性。エディタ表示と SVG 出力の両方がこれを使う。 */
export type StrokeShape =
  | { kind: 'stroke'; d: string; strokeWidth: string }
  | { kind: 'fill'; d: string };

/** 中心点 center（SVG 座標）に置いたペン先矩形の 4 頂点 */
export function nibCorners(center: Point, nib: CMNibConfig, unitMm: number): Point[] {
  const theta = (nib.angleDeg * Math.PI) / 180;
  const halfW = mmToSvg(nib.widthMm, unitMm) / 2;
  const halfT = mmToSvg(nib.thicknessMm, unitMm) / 2;
  const u = { x: halfW * Math.cos(theta), y: halfW * Math.sin(theta) };
  const v = { x: -halfT * Math.sin(theta), y: halfT * Math.cos(theta) };
  return [
    { x: center.x + u.x + v.x, y: center.y + u.y + v.y },
    { x: center.x - u.x + v.x, y: center.y - u.y + v.y },
    { x: center.x - u.x - v.x, y: center.y - u.y - v.y },
    { x: center.x + u.x - v.x, y: center.y + u.y - v.y },
  ];
}

/** 直線に沿ってペン先を掃引した輪郭（両端のペン先矩形 8 頂点の凸包） */
export function sweepLine(p0: Point, p1: Point, nib: CMNibConfig, unitMm: number): Point[] {
  return convexHull([...nibCorners(p0, nib, unitMm), ...nibCorners(p1, nib, unitMm)]);
}

const polygonPath = (points: readonly Point[]): string =>
  `M${points.map(formatPoint).join('L')}Z`;

export function buildStrokeShape(
  { geometry, nib }: { geometry: StrokeObject['geometry']; nib: NibConfig },
  unitMm: number,
): StrokeShape {
  const p0 = toSvgPoint(geometry.p0);
  const p1 = toSvgPoint(geometry.p1);
  if (nib.type === 'M') {
    return {
      kind: 'stroke',
      d: `M${formatPoint(p0)}L${formatPoint(p1)}`,
      strokeWidth: formatNumber(mmToSvg(nib.widthMm, unitMm)),
    };
  }
  return { kind: 'fill', d: polygonPath(sweepLine(p0, p1, nib, unitMm)) };
}
