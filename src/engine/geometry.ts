import type { Point } from '../types/document';

/** これ以下の外積は同一直線上とみなす（SVG ユニットの 2 乗） */
const COLLINEAR_EPSILON = 1e-6;

const cross = (o: Point, a: Point, b: Point): number =>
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
