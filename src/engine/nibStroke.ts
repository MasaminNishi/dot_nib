import type { CMNibConfig, GeometryData, NibConfig, Point } from '../types/document';
import { convexHull, cross, distance, flattenGeometry, simplifyPolyline } from './geometry';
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

/** 他の線とつながる端の形。点から線の奥を見て、左回り側 (ccw) と右回り側 (cw) の縁に分ける */
export interface EndCap {
  /** 縁の側から点へ向かう順 */
  ccw: Point[];
  cw: Point[];
  /** 線の端の点。null なら ccw と cw を直接つなぐ */
  apex: Point | null;
}

/** ストロークの両端のうち、形を差し替えるもの */
export interface StrokeEnds {
  start?: EndCap;
  finish?: EndCap;
}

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
 * ends で指定した端は、つなぎ目用の形に差し替える。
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
  ends: StrokeEnds = {},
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

  const outline = vertices.map((p, i) => {
    const cap =
      i === segments.length - 1 ? ends.finish : i === vertices.length - 1 ? ends.start : undefined;
    if (cap) return [...cap.cw, ...(cap.apex ? [cap.apex] : []), ...cap.ccw.toReversed()];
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

  // 差し替えた端より外側に残っている縁の点を取り除く
  const trim = (from: number, step: 1 | -1, limit: Point | undefined, outward: Point) => {
    if (!limit) return;
    const stop = step === 1 ? (from < segments.length ? segments.length - 1 : vertices.length - 1)
      : from < segments.length ? -1 : segments.length - 1;
    for (let i = from; i !== stop; i += step) {
      const kept = outline[i]!.filter(
        (q) => (q.x - limit.x) * outward.x + (q.y - limit.y) * outward.y < -1e-6,
      );
      if (kept.length === outline[i]!.length) break;
      outline[i] = kept;
    }
  };
  const last = segments.length - 1;
  if (ends.finish) {
    trim(last - 1, -1, ends.finish.cw[0], directions[last]!);
    trim(last + 1, 1, ends.finish.ccw[0], directions[last]!);
  }
  if (ends.start) {
    trim(vertices.length - 2, -1, ends.start.cw[0], directions.at(-1)!);
    trim(0, 1, ends.start.ccw[0], directions.at(-1)!);
  }
  return outline.flat();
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

/** 円の線の太さの上限（半径に対する比率） */
const RING_WIDTH_RATIO = 0.35;

/** 太さが変化する円。中心を共有する内外 2 つの楕円で表す（SVG 単位） */
interface Ring {
  center: Point;
  radius: number;
  /** 楕円の第 1 軸の向き（度）。ペン先の幅方向 */
  angleDeg: number;
  /** 第 1 軸の向きと、それに直交する向きでの線の太さ */
  widths: [number, number];
}

/**
 * 「変化する」CM ニブの円の形。
 * ペン先をそのまま一周させると、小さい円では内側が目の形に尖り、外側も歪む。
 * そこで内外を楕円にし、線の太さを半径に応じて控える（細幅より細くはしない）。
 */
function angledRing(geometry: GeometryData, nib: NibConfig, unitMm: number): Ring | null {
  if (geometry.kind !== 'circle' || nib.type !== 'CM' || nib.widthMode !== 'angled') return null;
  const radius = distance(geometry.center, geometry.rim) * UNIT_SCALE;
  const width = mmToSvg(nib.widthMm, unitMm);
  const thickness = mmToSvg(nib.thicknessMm, unitMm);
  const limit = Math.max(radius * RING_WIDTH_RATIO, Math.min(width, thickness));
  return {
    center: toSvgPoint(geometry.center),
    radius,
    angleDeg: nib.angleDeg,
    widths: [Math.min(width, limit), Math.min(thickness, limit)],
  };
}

function ringPath({ center, radius, angleDeg, widths }: Ring, decimals?: number): string {
  const theta = (angleDeg * Math.PI) / 180;
  const ellipse = (side: 1 | -1): string => {
    const [a, b] = widths.map((width) => radius + (side * width) / 2) as [number, number];
    if (a <= 0 || b <= 0) return ''; // 線が半径より太く、穴が残らない
    const axis = { x: a * Math.cos(theta), y: a * Math.sin(theta) };
    const from = formatPoint({ x: center.x + axis.x, y: center.y + axis.y }, decimals);
    const to = formatPoint({ x: center.x - axis.x, y: center.y - axis.y }, decimals);
    const radii = `${formatNumber(a, decimals)} ${formatNumber(b, decimals)}`;
    // 内側は逆回りにして、fill-rule="nonzero" でも穴になるようにする
    const half = `A${radii} ${formatNumber(angleDeg, decimals)} 0 ${side === 1 ? 1 : 0} `;
    return `M${from}${half}${to}${half}${from}Z`;
  };
  return ellipse(1) + ellipse(-1);
}

/** 外側の楕円上の点列 */
function ringOutline({ center, radius, angleDeg, widths }: Ring): Point[] {
  const theta = (angleDeg * Math.PI) / 180;
  const [a, b] = widths.map((width) => radius + width / 2) as [number, number];
  return Array.from({ length: 360 }, (_, i) => {
    const t = (i * Math.PI) / 180;
    const [u, v] = [a * Math.cos(t), b * Math.sin(t)];
    return {
      x: center.x + u * Math.cos(theta) - v * Math.sin(theta),
      y: center.y + u * Math.sin(theta) + v * Math.cos(theta),
    };
  });
}

/** 円の中心線から縁までの距離。direction は接線の向き（単位ベクトル） */
function ringHalfWidth({ radius, angleDeg, widths }: Ring, direction: Point): number {
  const theta = (angleDeg * Math.PI) / 180;
  // 中心から見た向きは接線と直交する
  const u = -direction.y * Math.cos(theta) + direction.x * Math.sin(theta);
  const v = direction.y * Math.sin(theta) + direction.x * Math.cos(theta);
  const reach = (side: 1 | -1) => {
    const [a, b] = widths.map((width) => Math.max(0, radius + (side * width) / 2)) as [number, number];
    return a === 0 || b === 0 ? 0 : 1 / Math.hypot(u / a, v / b);
  };
  return Math.min(reach(1) - radius, radius - reach(-1));
}

/** 進行方向 direction での、中心線から縁までの距離（SVG 単位） */
export function strokeHalfWidth(
  geometry: GeometryData,
  nib: NibConfig,
  unitMm: number,
  direction: Point,
): number {
  const ring = angledRing(geometry, nib, unitMm);
  return ring ? ringHalfWidth(ring, direction) : bandHalfWidth(nib, unitMm, direction);
}

const hasEnds = (ends: StrokeEnds | undefined): boolean =>
  ends?.start !== undefined || ends?.finish !== undefined;

function sweepPath(geometry: GeometryData): Point[] {
  if (geometry.kind !== 'line') return flattenGeometry(geometry);
  const { p0, p1 } = geometry;
  const isDot = p0.x === p1.x && p0.y === p1.y;
  return isDot ? [toSvgPoint(p0)] : [toSvgPoint(p0), toSvgPoint(p1)];
}

/** 進行方向 direction（単位ベクトル）に対する、中心線から縁までの距離（SVG 単位） */
function bandHalfWidth(nib: NibConfig, unitMm: number, direction: Point): number {
  const constantMm = constantWidthMm(nib);
  if (constantMm !== null || nib.type === 'M') return mmToSvg(maxWidthMm(nib), unitMm) / 2;
  return Math.max(
    ...nibCorners(ORIGIN, nib, unitMm).map((c) => direction.x * c.y - direction.y * c.x),
  );
}

/** 線の輪郭（簡略化前）。太さが変化する円では外側の縁だけを返す */
function sweepGeometry(
  geometry: GeometryData,
  nib: NibConfig,
  unitMm: number,
  ends?: StrokeEnds,
): Point[] {
  const ring = angledRing(geometry, nib, unitMm);
  if (ring) return ringOutline(ring);
  const constantMm = constantWidthMm(nib);
  if (nib.type === 'CM' && constantMm === null) {
    if (geometry.kind === 'line' && !hasEnds(ends))
      return sweepLine(toSvgPoint(geometry.p0), toSvgPoint(geometry.p1), nib, unitMm);
    return sweepPolyline(sweepPath(geometry), nibCorners(ORIGIN, nib, unitMm), undefined, ends);
  }
  const width = mmToSvg(constantMm ?? nib.widthMm, unitMm);
  const path = sweepPath(geometry);
  // 円には端がないので、角形に延ばさず一周をそのままつなぐ
  const isSquare = nib.type === 'CM' && geometry.kind !== 'circle';
  if (isSquare && path.length === 1) return squareAt(path[0]!, width / 2);
  return sweepPolyline(path, roundNib(width / 2), isSquare ? width / 2 : undefined, ends);
}

/** 中心パスを SVG のパスコマンドで表す */
export function centerPath(geometry: GeometryData, decimals?: number): string {
  const at = (p: Point) => formatPoint(toSvgPoint(p), decimals);
  if (geometry.kind === 'circle') {
    const { center, rim } = geometry;
    const opposite = { x: center.x * 2 - rim.x, y: center.y * 2 - rim.y };
    const r = formatNumber(distance(center, rim) * UNIT_SCALE, decimals);
    const half = `A${r} ${r} 0 0 1 `;
    return `M${at(rim)}${half}${at(opposite)}${half}${at(rim)}Z`;
  }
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
  /** 他の線とつながる端の形（resolveJoints の結果） */
  ends?: StrokeEnds;
}

export function buildStrokeShape(
  { geometry, nib }: { geometry: GeometryData; nib: NibConfig },
  unitMm: number,
  { outline = false, decimals, ends }: ShapeOptions = {},
): StrokeShape {
  const constantMm = constantWidthMm(nib);
  if (constantMm !== null && !outline && !hasEnds(ends)) {
    return {
      kind: 'stroke',
      d: centerPath(geometry, decimals),
      strokeWidth: formatNumber(mmToSvg(constantMm, unitMm)),
      linecap: nib.type === 'M' ? 'round' : 'square',
    };
  }
  const ring = angledRing(geometry, nib, unitMm);
  if (ring) return { kind: 'fill', d: ringPath(ring, decimals) };
  const points = simplifyOutline(sweepGeometry(geometry, nib, unitMm, ends), nib, unitMm);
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
  ends: readonly StrokeEnds[] = [],
): Bounds | null {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [i, { geometry, nib }] of strokes.entries()) {
    for (const { x, y } of sweepGeometry(geometry, nib, unitMm, ends[i])) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return left === Infinity ? null : { x: left, y: top, width: right - left, height: bottom - top };
}
