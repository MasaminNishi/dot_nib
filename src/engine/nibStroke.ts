import type { CMNibConfig, GeometryData, NibConfig, Point } from '../types/document';
import { convexHull, cross, flattenGeometry, simplifyPolyline } from './geometry';
import { formatNumber, formatPoint, mmToSvg, toSvgPoint, UNIT_SCALE } from './units';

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

/**
 * 折れ線に沿ってペン先を掃引した輪郭を、単一の閉ループとして返す。
 *
 * 中心線を往復する閉路とペン先矩形の畳み込み（convolution）を作る。往路が左輪郭、
 * 復路が右輪郭、両端の折り返しがキャップになる。向きが変わる点では、曲がる方向に
 * ペン先の角を順にたどる。これにより掃引領域の内側の回転数は必ず 0 以外になり、
 * 急カーブで輪郭が自己交差しても fill-rule="nonzero" で白抜けしない。
 */
export function sweepPolyline(path: readonly Point[], nib: CMNibConfig, unitMm: number): Point[] {
  const corners = nibCorners({ x: 0, y: 0 }, nib, unitMm);
  const count = corners.length;
  const segments = path.slice(1).map((b, i) => ({
    x: b.x - path[i]!.x,
    y: b.y - path[i]!.y,
  }));
  if (segments.length === 0) return path.flatMap((p) => nibCorners(p, nib, unitMm));

  /** 進行方向 d の左側に最も張り出す角 */
  const leftCorner = (d: Point): number => {
    const reach = corners.map((c) => d.x * c.y - d.y * c.x);
    return reach.indexOf(Math.max(...reach));
  };
  const directions = [...segments, ...segments.toReversed().map((d) => ({ x: -d.x, y: -d.y }))];
  const vertices = [...path.slice(1), ...path.slice(0, -1).toReversed()];

  return vertices.flatMap((p, i) => {
    const incoming = directions[i]!;
    const outgoing = directions[(i + 1) % directions.length]!;
    const from = leftCorner(incoming);
    const to = leftCorner(outgoing);
    // 真後ろへの折り返し（端のキャップを含む）は、ペン先の外周をたどる負の向きに回る
    const sine = cross({ x: 0, y: 0 }, incoming, outgoing);
    const cosine = incoming.x * outgoing.x + incoming.y * outgoing.y;
    const isReversal = cosine < 0 && Math.abs(sine) < -cosine * 1e-9;
    let step = isReversal || sine <= 0 ? -1 : 1;
    let steps = (((to - from) * step) % count + count) % count;
    // 180° 未満の旋回で 3 つ進むことはない。辺と平行な向きでの丸め誤差なので逆に 1 つ戻る
    if (!isReversal && steps === count - 1) {
      step = -step;
      steps = 1;
    }
    return Array.from({ length: steps + 1 }, (_, k) => {
      const corner = corners[(from + step * k + count * 2) % count]!;
      return { x: p.x + corner.x, y: p.y + corner.y };
    });
  });
}

const SIMPLIFY_EPSILON = 0.15;

function sweepGeometry(geometry: GeometryData, nib: CMNibConfig, unitMm: number): Point[] {
  if (geometry.kind === 'line')
    return sweepLine(toSvgPoint(geometry.p0), toSvgPoint(geometry.p1), nib, unitMm);
  const outline = sweepPolyline(flattenGeometry(geometry), nib, unitMm);
  // 極薄のペン先では、簡略化の誤差が線の細さに影響しないよう許容値を下げる
  const epsilon = Math.min(SIMPLIFY_EPSILON, mmToSvg(nib.thicknessMm, unitMm) / 10);
  return simplifyPolyline([...outline, outline[0]!], epsilon).slice(0, -1);
}

const polygonPath = (points: readonly Point[]): string =>
  `M${points.map(formatPoint).join('L')}Z`;

/** 中心パスを SVG のパスコマンドで表す */
export function centerPath(geometry: GeometryData): string {
  const at = (p: Point) => formatPoint(toSvgPoint(p));
  const start = `M${at(geometry.p0)}`;
  const end = at(geometry.p1);
  switch (geometry.kind) {
    case 'line':
      return `${start}L${end}`;
    case 'quad':
      return `${start}Q${at(geometry.cp)} ${end}`;
    case 'cubic':
      return `${start}C${at(geometry.cp1)} ${at(geometry.cp2)} ${end}`;
    case 'arc': {
      const r = formatNumber(geometry.radiusGrid * UNIT_SCALE);
      return `${start}A${r} ${r} 0 ${Number(geometry.largeArc)} ${Number(geometry.sweep)} ${end}`;
    }
  }
}

export function buildStrokeShape(
  { geometry, nib }: { geometry: GeometryData; nib: NibConfig },
  unitMm: number,
): StrokeShape {
  return nib.type === 'M'
    ? {
        kind: 'stroke',
        d: centerPath(geometry),
        strokeWidth: formatNumber(mmToSvg(nib.widthMm, unitMm)),
      }
    : { kind: 'fill', d: polygonPath(sweepGeometry(geometry, nib, unitMm)) };
}
