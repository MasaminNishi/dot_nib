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
 * corners は原点を中心とするペン先の凸多角形（偏角の昇順）。
 *
 * 中心線を往復する閉路とペン先矩形の畳み込み（convolution）を作る。往路が左輪郭、
 * 復路が右輪郭、両端の折り返しがキャップになる。向きが変わる点では、曲がる方向に
 * ペン先の角を順にたどる。これにより掃引領域の内側の回転数は必ず 0 以外になり、
 * 急カーブで輪郭が自己交差しても fill-rule="nonzero" で白抜けしない。
 */
export function sweepPolyline(path: readonly Point[], corners: readonly Point[]): Point[] {
  const count = corners.length;
  const segments = path.slice(1).map((b, i) => ({
    x: b.x - path[i]!.x,
    y: b.y - path[i]!.y,
  }));
  if (segments.length === 0)
    return path.flatMap((p) => corners.map((c) => ({ x: p.x + c.x, y: p.y + c.y })));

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
    // 180° 未満の旋回でほぼ一周することはない。辺と平行な向きでの丸め誤差なので逆に戻る
    if (!isReversal && steps >= count * 0.75) {
      step = -step;
      steps = count - steps;
    }
    return Array.from({ length: steps + 1 }, (_, k) => {
      const corner = corners[(from + step * k + count * 2) % count]!;
      return { x: p.x + corner.x, y: p.y + corner.y };
    });
  });
}

const SIMPLIFY_EPSILON = 0.15;
const ORIGIN: Point = { x: 0, y: 0 };
const ROUND_NIB_SIDES = 64;

/** 原点を中心とするペン先の凸多角形。M ニブの円は正多角形で近似する。 */
export function nibPolygon(nib: NibConfig, unitMm: number): Point[] {
  if (nib.type === 'CM') return nibCorners(ORIGIN, nib, unitMm);
  const radius = mmToSvg(nib.widthMm, unitMm) / 2;
  return Array.from({ length: ROUND_NIB_SIDES }, (_, i) => {
    const angle = (i / ROUND_NIB_SIDES) * Math.PI * 2;
    return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
  });
}

function sweepGeometry(geometry: GeometryData, nib: NibConfig, unitMm: number): Point[] {
  if (geometry.kind === 'line' && nib.type === 'CM')
    return sweepLine(toSvgPoint(geometry.p0), toSvgPoint(geometry.p1), nib, unitMm);
  const outline = sweepPolyline(flattenGeometry(geometry), nibPolygon(nib, unitMm));
  // 極薄のペン先の太さや M ニブの丸い端が崩れないよう、ペン先の大きさに応じて許容値を下げる
  const detail = nib.type === 'CM' ? nib.thicknessMm / 10 : nib.widthMm / 100;
  const epsilon = Math.min(SIMPLIFY_EPSILON, mmToSvg(detail, unitMm));
  return simplifyPolyline([...outline, outline[0]!], epsilon).slice(0, -1);
}

/** 中心パスを SVG のパスコマンドで表す */
export function centerPath(geometry: GeometryData, decimals?: number): string {
  const at = (p: Point) => formatPoint(toSvgPoint(p), decimals);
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
      const r = formatNumber(geometry.radiusGrid * UNIT_SCALE, decimals);
      return `${start}A${r} ${r} 0 ${Number(geometry.largeArc)} ${Number(geometry.sweep)} ${end}`;
    }
  }
}

export interface ShapeOptions {
  /** M ニブも塗りつぶしパスに変換する */
  outline?: boolean;
  /** 座標の小数点以下の桁数 */
  decimals?: number;
}

export function buildStrokeShape(
  { geometry, nib }: { geometry: GeometryData; nib: NibConfig },
  unitMm: number,
  { outline = false, decimals }: ShapeOptions = {},
): StrokeShape {
  if (nib.type === 'M' && !outline) {
    return {
      kind: 'stroke',
      d: centerPath(geometry, decimals),
      strokeWidth: formatNumber(mmToSvg(nib.widthMm, unitMm)),
    };
  }
  const points = sweepGeometry(geometry, nib, unitMm);
  return { kind: 'fill', d: `M${points.map((p) => formatPoint(p, decimals)).join('L')}Z` };
}

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 線の太さを含む描画範囲（SVG 座標）。ストロークがなければ null */
export function strokeBounds(
  strokes: readonly { geometry: GeometryData; nib: NibConfig }[],
  unitMm: number,
): Bounds | null {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { geometry, nib } of strokes) {
    const polygon = nibPolygon(nib, unitMm);
    const rx = Math.max(...polygon.map((p) => p.x));
    const ry = Math.max(...polygon.map((p) => p.y));
    for (const { x, y } of flattenGeometry(geometry)) {
      left = Math.min(left, x - rx);
      right = Math.max(right, x + rx);
      top = Math.min(top, y - ry);
      bottom = Math.max(bottom, y + ry);
    }
  }
  return left === Infinity ? null : { x: left, y: top, width: right - left, height: bottom - top };
}
