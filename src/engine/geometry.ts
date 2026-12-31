import type { GeometryData, Point } from '../types/document';
import { toSvgPoint, UNIT_SCALE } from './units';

/** これ以下の外積は同一直線上とみなす（SVG ユニットの 2 乗） */
const COLLINEAR_EPSILON = 1e-6;

export const cross = (o: Point, a: Point, b: Point): number =>
  (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

function halfHull(points: readonly Point[]): Point[] {
  const hull: Point[] = [];
  for (const p of points) {
    for (;;) {
      const a = hull.at(-2);
      const b = hull.at(-1);
      if (!a || !b || cross(a, b, p) > COLLINEAR_EPSILON) break;
      hull.pop();
    }
    hull.push(p);
  }
  hull.pop(); // 終点はもう片側の始点と重複する
  return hull;
}

/**
 * Andrew's monotone chain による凸包。
 * 同一直線上の中間点と重複点は取り除く。
 */
export function convexHull(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  return [...halfHull(sorted), ...halfHull(sorted.reverse())];
}

const lerp = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

export const distance = (a: Point, b: Point): number => Math.hypot(b.x - a.x, b.y - a.y);

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const lengthSq = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  if (lengthSq === 0) return distance(p, a);
  const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / lengthSq;
  return distance(p, lerp(a, b, Math.min(1, Math.max(0, t))));
}

type ArcGeometry = Extract<GeometryData, { kind: 'arc' }>;

/** SVG の端点表現の円弧を、中心・開始角・回転量に変換する（グリッド単位） */
export function arcCenter({ p0, p1, radiusGrid, largeArc, sweep }: ArcGeometry): {
  center: Point;
  radius: number;
  startAngle: number;
  deltaAngle: number;
} {
  const chord = distance(p0, p1);
  // 弦に届かない半径は、SVG の規定と同じく半円になるまで広げる
  const radius = Math.max(radiusGrid, chord / 2);
  const offset =
    chord === 0 ? 0 : (Math.sqrt(radius ** 2 - (chord / 2) ** 2) / chord) * (largeArc === sweep ? -1 : 1);
  const center = {
    x: (p0.x + p1.x) / 2 - (p1.y - p0.y) * offset,
    y: (p0.y + p1.y) / 2 + (p1.x - p0.x) * offset,
  };
  const startAngle = Math.atan2(p0.y - center.y, p0.x - center.x);
  const endAngle = Math.atan2(p1.y - center.y, p1.x - center.x);
  const turn = Math.PI * 2;
  const ccw = (((endAngle - startAngle) % turn) + turn) % turn;
  return { center, radius, startAngle, deltaAngle: sweep ? ccw : ccw - turn };
}

/** パラメータ t ∈ [0, 1] から点（グリッド単位）を求める関数を返す */
export function curveEvaluator(geometry: GeometryData): (t: number) => Point {
  if (geometry.kind === 'circle') {
    const { center, rim } = geometry;
    const radius = distance(center, rim);
    const start = Math.atan2(rim.y - center.y, rim.x - center.x);
    return (t) => ({
      x: center.x + radius * Math.cos(start + Math.PI * 2 * t),
      y: center.y + radius * Math.sin(start + Math.PI * 2 * t),
    });
  }
  const { p0, p1 } = geometry;
  switch (geometry.kind) {
    case 'line':
      return (t) => lerp(p0, p1, t);
    case 'quad': {
      const { cp } = geometry;
      return (t) => lerp(lerp(p0, cp, t), lerp(cp, p1, t), t);
    }
    case 'cubic': {
      const { cp1, cp2 } = geometry;
      return (t) => {
        const middle = lerp(cp1, cp2, t);
        return lerp(lerp(lerp(p0, cp1, t), middle, t), lerp(middle, lerp(cp2, p1, t), t), t);
      };
    }
    case 'arc': {
      const { center, radius, startAngle, deltaAngle } = arcCenter(geometry);
      return (t) => ({
        x: center.x + radius * Math.cos(startAngle + deltaAngle * t),
        y: center.y + radius * Math.sin(startAngle + deltaAngle * t),
      });
    }
  }
}

/** 1 グリッドあたり最低 16 分割 */
const MAX_SAMPLE_STEP = UNIT_SCALE / 16;
const FLATNESS = 0.02;
const INITIAL_SEGMENTS = 8;
const MAX_DEPTH = 12;

/** 曲線を適応的にサンプリングした点列（SVG 座標、連続する重複点なし） */
export function flattenGeometry(geometry: GeometryData): Point[] {
  const at = curveEvaluator(geometry);
  const evaluate = (t: number) => toSvgPoint(at(t));
  const points = [evaluate(0)];

  const subdivide = (t0: number, a: Point, t1: number, b: Point, depth: number) => {
    const tm = (t0 + t1) / 2;
    const middle = evaluate(tm);
    // 中点だけでは、折り返しの先端が区間内にあるときに見落とす
    const probes = [evaluate((t0 + tm) / 2), middle, evaluate((tm + t1) / 2)];
    const fine =
      distance(a, b) <= MAX_SAMPLE_STEP &&
      probes.every((p) => distanceToSegment(p, a, b) <= FLATNESS);
    if (fine || depth === 0) {
      if (distance(points.at(-1)!, b) > 1e-6) points.push(b);
      return;
    }
    subdivide(t0, a, tm, middle, depth - 1);
    subdivide(tm, middle, t1, b, depth - 1);
  };
  for (let i = 0; i < INITIAL_SEGMENTS; i++) {
    const t0 = i / INITIAL_SEGMENTS;
    const t1 = (i + 1) / INITIAL_SEGMENTS;
    subdivide(t0, evaluate(t0), t1, evaluate(t1), MAX_DEPTH);
  }
  return points;
}

/** Ramer-Douglas-Peucker 法。両端の点は必ず残る。 */
export function simplifyPolyline(points: readonly Point[], epsilon: number): Point[] {
  const keep = new Set([0, points.length - 1]);
  const stack: [number, number][] = [[0, points.length - 1]];
  for (let range = stack.pop(); range; range = stack.pop()) {
    const [first, last] = range;
    let farthest = -1;
    let max = epsilon;
    for (let i = first + 1; i < last; i++) {
      const d = distanceToSegment(points[i]!, points[first]!, points[last]!);
      if (d > max) {
        max = d;
        farthest = i;
      }
    }
    if (farthest < 0) continue;
    keep.add(farthest);
    stack.push([first, farthest], [farthest, last]);
  }
  return points.filter((_, i) => keep.has(i));
}
