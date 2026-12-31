import type { CMNibConfig, GeometryData, NibConfig, Point } from '../types/document';
import { convexHull, cross, flattenGeometry, simplifyPolyline } from './geometry';
import { formatNumber, formatPoint, mmToSvg, toSvgPoint, UNIT_SCALE } from './units';

/** 描画に必要な <path> の属性。エディタ表示と SVG 出力の両方がこれを使う。 */
export type StrokeShape =
  | { kind: 'stroke'; d: string; strokeWidth: string; linecap: 'round' | 'square' }
  | { kind: 'fill'; d: string };

/** 方向によらず一定になる線の太さ（mm）。角度で変わるニブなら null */
const constantWidthMm = (nib: NibConfig): number | null => {
  if (nib.type === 'M' || nib.widthMode === 'thick') return nib.widthMm;
  return nib.widthMode === 'thin' ? nib.thicknessMm : null;
};

/** 線の最大の太さ（mm） */
export const maxWidthMm = (nib: NibConfig): number => constantWidthMm(nib) ?? nib.widthMm;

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
 * squareCap を指定すると、両端をペン先の形ではなく、その長さだけ延ばした角形にする。
 *
 * 中心線を往復する閉路とペン先矩形の畳み込み（convolution）を作る。往路が左輪郭、
 * 復路が右輪郭、両端の折り返しがキャップになる。向きが変わる点では、曲がる方向に
 * ペン先の角を順にたどる。これにより掃引領域の内側の回転数は必ず 0 以外になり、
 * 急カーブで輪郭が自己交差しても fill-rule="nonzero" で白抜けしない。
 */
export function sweepPolyline(
  path: readonly Point[],
  corners: readonly Point[],
  squareCap?: number,
): Point[] {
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
    const isCap = i === segments.length - 1 || i === vertices.length - 1;
    if (isCap && squareCap !== undefined) {
      const scale = squareCap / Math.hypot(incoming.x, incoming.y);
      const d = { x: incoming.x * scale, y: incoming.y * scale };
      const [a, b] = [corners[from]!, corners[to]!];
      return [
        { x: p.x + a.x, y: p.y + a.y },
        { x: p.x + d.x - d.y, y: p.y + d.y + d.x },
        { x: p.x + d.x + d.y, y: p.y + d.y - d.x },
        { x: p.x + b.x, y: p.y + b.y },
      ];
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

/** 円を近似する正多角形 */
function roundNib(radius: number): Point[] {
  return Array.from({ length: ROUND_NIB_SIDES }, (_, i) => {
    const angle = (i / ROUND_NIB_SIDES) * Math.PI * 2;
    return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
  });
}

const squareAt = (p: Point, half: number): Point[] => [
  { x: p.x - half, y: p.y - half },
  { x: p.x + half, y: p.y - half },
  { x: p.x + half, y: p.y + half },
  { x: p.x - half, y: p.y + half },
];

function simplifyOutline(outline: Point[], nib: NibConfig, unitMm: number): Point[] {
  const constantMm = constantWidthMm(nib);
  // 極薄のペン先の太さや丸い端が崩れないよう、線の細さに応じて許容値を下げる
  const detailMm =
    nib.type === 'CM' && constantMm === null ? nib.thicknessMm / 10 : maxWidthMm(nib) / 100;
  const epsilon = Math.min(SIMPLIFY_EPSILON, mmToSvg(detailMm, unitMm));
  return simplifyPolyline([...outline, outline[0]!], epsilon).slice(0, -1);
}

/** 線の輪郭（簡略化前） */
function sweepGeometry(geometry: GeometryData, nib: NibConfig, unitMm: number): Point[] {
  const constantMm = constantWidthMm(nib);
  if (nib.type === 'CM' && constantMm === null) {
    if (geometry.kind === 'line')
      return sweepLine(toSvgPoint(geometry.p0), toSvgPoint(geometry.p1), nib, unitMm);
    return sweepPolyline(flattenGeometry(geometry), nibCorners(ORIGIN, nib, unitMm));
  }
  const width = mmToSvg(constantMm ?? nib.widthMm, unitMm);
  const path = flattenGeometry(geometry);
  const isSquare = nib.type === 'CM';
  if (isSquare && path.length === 1) return squareAt(path[0]!, width / 2);
  return sweepPolyline(path, roundNib(width / 2), isSquare ? width / 2 : undefined);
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
  /** 太さが一定の線も塗りつぶしパスに変換する */
  outline?: boolean;
  /** 座標の小数点以下の桁数 */
  decimals?: number;
}

export function buildStrokeShape(
  { geometry, nib }: { geometry: GeometryData; nib: NibConfig },
  unitMm: number,
  { outline = false, decimals }: ShapeOptions = {},
): StrokeShape {
  const constantMm = constantWidthMm(nib);
  if (constantMm !== null && !outline) {
    return {
      kind: 'stroke',
      d: centerPath(geometry, decimals),
      strokeWidth: formatNumber(mmToSvg(constantMm, unitMm)),
      linecap: nib.type === 'M' ? 'round' : 'square',
    };
  }
  const points = simplifyOutline(sweepGeometry(geometry, nib, unitMm), nib, unitMm);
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
    for (const { x, y } of sweepGeometry(geometry, nib, unitMm)) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return left === Infinity ? null : { x: left, y: top, width: right - left, height: bottom - top };
}
