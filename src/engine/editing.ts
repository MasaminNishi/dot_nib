import type { GeometryData, Point, StrokeObject } from '../types/document';
import { arcThrough } from './drawing';
import { curveEvaluator, distance, distanceToSegment, flattenGeometry } from './geometry';
import { maxWidthMm } from './nibStroke';
import {
  ROTATE_90,
  transformGeometry,
  transformNib,
  translateGeometry,
  type Matrix,
} from './transform';
import { mmToSvg, toSvgPoint } from './units';

export type HandleKey = 'p0' | 'p1' | 'cp' | 'cp1' | 'cp2' | 'through' | 'center' | 'rim';

export interface Handle {
  key: HandleKey;
  point: Point;
}

/** ドラッグで編集できる点。円弧は弧の中央を通過点ハンドルとして持つ。 */
export function geometryHandles(geometry: GeometryData): Handle[] {
  if (geometry.kind === 'circle')
    return [
      { key: 'center', point: geometry.center },
      { key: 'rim', point: geometry.rim },
    ];
  const ends: Handle[] = [
    { key: 'p0', point: geometry.p0 },
    { key: 'p1', point: geometry.p1 },
  ];
  switch (geometry.kind) {
    case 'line':
      return ends;
    case 'quad':
      return [...ends, { key: 'cp', point: geometry.cp }];
    case 'cubic':
      return [...ends, { key: 'cp1', point: geometry.cp1 }, { key: 'cp2', point: geometry.cp2 }];
    case 'arc':
      return [...ends, { key: 'through', point: curveEvaluator(geometry)(0.5) }];
  }
}

/** ハンドルを移動した形。形が定まらない位置なら元のまま返す。 */
export function moveHandle(geometry: GeometryData, key: HandleKey, point: Point): GeometryData {
  if (geometry.kind === 'circle') {
    const { center } = geometry;
    // 中心は円ごと動かし、円周上の点は半径を変える
    if (key === 'center')
      return translateGeometry(geometry, { x: point.x - center.x, y: point.y - center.y });
    return distance(center, point) === 0 ? geometry : { ...geometry, rim: point };
  }
  if (geometry.kind !== 'arc') return { ...geometry, [key]: point };
  if (key === 'through') {
    const arc = arcThrough(geometry.p0, geometry.p1, point);
    return arc.kind === 'arc' ? arc : geometry;
  }
  const moved = { ...geometry, [key]: point };
  const chord = distance(moved.p0, moved.p1);
  if (chord === 0) return geometry;
  // 弦の長さに合わせて半径も伸縮し、弧の角度を保つ
  return {
    ...moved,
    radiusGrid: (geometry.radiusGrid * chord) / distance(geometry.p0, geometry.p1),
  };
}

function distanceToGeometry(p: Point, geometry: GeometryData): number {
  const path = flattenGeometry(geometry);
  if (path.length === 1) return distance(p, path[0]!);
  return Math.min(...path.slice(1).map((b, i) => distanceToSegment(p, path[i]!, b)));
}

/** 細い線でも選びやすくするための最小の当たり判定（SVG 単位） */
const HIT_TOLERANCE = 12;

/** point（グリッド座標）にある最前面のストローク */
export function strokeAt(
  strokes: readonly StrokeObject[],
  point: Point,
  unitMm: number,
): StrokeObject | undefined {
  const p = toSvgPoint(point);
  return strokes.findLast(
    ({ geometry, nib }) =>
      distanceToGeometry(p, geometry) <= Math.max(HIT_TOLERANCE, mmToSvg(maxWidthMm(nib), unitMm) / 2),
  );
}

/** 2 点を対角とする矩形に、中心パス全体が収まるストローク */
export function strokesInRect(
  strokes: readonly StrokeObject[],
  a: Point,
  b: Point,
): StrokeObject[] {
  const [p, q] = [toSvgPoint(a), toSvgPoint(b)];
  const between = (v: number, m: number, n: number) => v >= Math.min(m, n) && v <= Math.max(m, n);
  return strokes.filter(({ geometry }) =>
    flattenGeometry(geometry).every((s) => between(s.x, p.x, q.x) && between(s.y, p.y, q.y)),
  );
}

/** 選択範囲の中心。変換後も点がグリッドに乗る位置へ補正する。 */
function pivot(strokes: readonly StrokeObject[], matrix: Matrix): Point {
  const points = strokes.flatMap(({ geometry }) =>
    geometryHandles(geometry)
      .filter(({ key }) => key !== 'through' && key !== 'rim')
      .map(({ point }) => point),
  );
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const center = {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
  if (matrix !== ROTATE_90) return center;
  // 90° 回転で点がグリッドに残るには、x + y が刻み幅の倍数である必要がある
  const fits = (step: number) =>
    points.every((p) => Number.isInteger(p.x / step) && Number.isInteger(p.y / step));
  const step = [1, 0.5].find(fits) ?? 0.25;
  const isOnGrid = Number.isInteger((center.x + center.y) / step);
  return isOnGrid ? center : { x: center.x - step / 2, y: center.y };
}

/** ストローク群をその中心で回転・反転する */
export function transformStrokes(
  strokes: readonly StrokeObject[],
  matrix: Matrix,
  transformNibAngle: boolean,
): StrokeObject[] {
  if (strokes.length === 0) return [];
  const center = pivot(strokes, matrix);
  return strokes.map((stroke) => ({
    ...stroke,
    geometry: transformGeometry(stroke.geometry, matrix, center),
    nib: transformNibAngle ? transformNib(stroke.nib, matrix) : stroke.nib,
  }));
}
