import type { GeometryData, InkMode, NibConfig, Point } from '../types/document';
import { cross, distance, distanceToSegment, flattenGeometry } from './geometry';
import { strokeHalfWidth, type EndCap, type StrokeEnds } from './nibStroke';

/**
 * 同じドットに集まる線の角を整える。
 *
 * 各線の端を単独で延ばすと、90° 以外で交わったときに端の角が飛び出す。そこで、点の周りで
 * 隣り合う 2 本ごとに、向かい合う縁どうしの交点（tip）を求め、点と tip を結ぶ線で両方を切る。
 * 基準は 2 本の線だけなので、図形全体をどの向きに回しても角の形は変わらない。
 */

export interface JointStroke {
  geometry: GeometryData;
  nib: NibConfig;
  inkMode: InkMode;
}

/** 点に集まる線の 1 本分。途中を通り抜ける線は、反対向きの 2 本として扱う */
interface Arm {
  stroke: number;
  /** 通り抜ける線なら null。その形は変えない */
  end: keyof StrokeEnds | null;
  /** 点から線の奥へ向かう点列（SVG 座標） */
  path: Point[];
  direction: Point;
  angle: number;
  halfWidth: number;
  /** 進行方向ごとの半幅 */
  halfWidthAt: (direction: Point) => number;
  isCircle: boolean;
  nib: NibConfig;
  inkMode: InkMode;
}

/** 角の先端を延ばす上限（最大の半幅に対する比率）。約 29° より鋭い角は平らに切り落とす */
const MITER_LIMIT = 4;
/** 内側の交点を探す範囲（最大の半幅に対する比率と、線の長さに対する比率） */
const TRIM_LIMIT = 12;
const TRIM_LENGTH_RATIO = 0.45;
/** 隣の線の下に潜り込ませる長さ。境目に背景色の細い筋が見えるのを防ぐ */
const OVERLAP = 4;
const ANGLE_EPSILON = 1e-4;

const add = (p: Point, d: Point, scale = 1): Point => ({
  x: p.x + d.x * scale,
  y: p.y + d.y * scale,
});
const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
const normal = (d: Point): Point => ({ x: -d.y, y: d.x });
const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function unit(from: Point, to: Point): Point {
  const length = distance(from, to);
  return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
}

interface FlatPath {
  isClosed: boolean;
  points: Point[];
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const flatPaths = new WeakMap<GeometryData, FlatPath>();

function flatPath(geometry: GeometryData): FlatPath {
  const cached = flatPaths.get(geometry);
  if (cached) return cached;
  const points = flattenGeometry(geometry);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const path = {
    isClosed: geometry.kind === 'circle',
    points,
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
  flatPaths.set(geometry, path);
  return path;
}

function createArm(
  { geometry, nib, inkMode }: JointStroke,
  stroke: number,
  end: Arm['end'],
  path: Point[],
  unitMm: number,
): Arm {
  const direction = unit(path[0]!, path[1]!);
  const halfWidthAt = (d: Point) => strokeHalfWidth(geometry, nib, unitMm, d);
  return {
    stroke,
    end,
    path,
    direction,
    angle: Math.atan2(direction.y, direction.x),
    halfWidth: halfWidthAt(direction),
    halfWidthAt,
    isCircle: geometry.kind === 'circle',
    nib,
    inkMode,
  };
}

/** 線の途中が点 p を通るとき、p から両側へ向かう点列を返す */
function pathsThrough(p: Point, path: FlatPath): Point[][] {
  const tolerance = 0.1;
  if (
    p.x < path.left - tolerance ||
    p.x > path.right + tolerance ||
    p.y < path.top - tolerance ||
    p.y > path.bottom + tolerance
  )
    return [];
  const { points } = path;
  // 円では、点列の始まりと終わりが重なる位置も途中とみなす
  if (path.isClosed && distance(p, points[0]!) < 0.2)
    return [
      [p, ...points.slice(1, -1)],
      [p, ...points.slice(1, -1).reverse()],
    ];
  if (!path.isClosed && (distance(p, points[0]!) < 1 || distance(p, points.at(-1)!) < 1)) return [];
  const index = points.findIndex(
    (a, i) => i + 1 < points.length && distanceToSegment(p, a, points[i + 1]!) <= tolerance,
  );
  if (index < 0) return [];
  const far = (q: Point) => distance(p, q) > 0.2;
  return [
    [p, ...points.slice(0, index + 1).reverse().filter(far)],
    [p, ...points.slice(index + 1).filter(far)],
  ];
}

/** 点の側から奥へ向かう縁の点列。side は進行方向に対して +1: 左回り側, -1: 右回り側 */
function edgePoints(arm: Arm, side: 1 | -1, widest: number): Point[] {
  const { path, direction, halfWidthAt } = arm;
  const total = path.slice(1).reduce((sum, b, i) => sum + distance(path[i]!, b), 0);
  const limit = Math.min(widest * TRIM_LIMIT, total * TRIM_LENGTH_RATIO);
  const foot = footOf(arm, side);
  const edge = [add(foot, direction, -widest * MITER_LIMIT)];
  let travelled = 0;
  for (let i = 0; i + 1 < path.length && travelled < limit; i++) {
    const [a, b] = [path[i]!, path[i + 1]!];
    const d = unit(a, b);
    const length = Math.min(distance(a, b), limit - travelled);
    const offset = add(a, normal(d), side * halfWidthAt(d));
    edge.push(offset, add(offset, d, length));
    travelled += length;
  }
  return edge;
}

/** 点における縁の位置 */
const footOf = ({ path, direction, halfWidth }: Arm, side: 1 | -1): Point =>
  add(path[0]!, normal(direction), side * halfWidth);

/** 線分 ab と cd の交点 */
function segmentIntersection(a: Point, b: Point, c: Point, d: Point): Point | null {
  const r = { x: b.x - a.x, y: b.y - a.y };
  const s = { x: d.x - c.x, y: d.y - c.y };
  const denominator = r.x * s.y - r.y * s.x;
  if (Math.abs(denominator) < 1e-9) return null;
  const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / denominator;
  const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / denominator;
  const slack = 1e-6;
  return t >= -slack && t <= 1 + slack && u >= -slack && u <= 1 + slack ? add(a, r, t) : null;
}

/** 2 つの縁の交点のうち、点 p に最も近いもの */
function edgeIntersection(p: Point, a: readonly Point[], b: readonly Point[]): Point | null {
  let nearest: Point | null = null;
  for (let i = 0; i + 1 < a.length; i++) {
    for (let j = 0; j + 1 < b.length; j++) {
      const hit = segmentIntersection(a[i]!, a[i + 1]!, b[j]!, b[j + 1]!);
      if (hit && (!nearest || distance(p, hit) < distance(p, nearest))) nearest = hit;
    }
  }
  return nearest;
}

/** 隣り合う 2 本の境目。点 p から tip までが共有する切り口になる */
interface Boundary {
  /** null なら切らずに重ねる */
  tip: Point | null;
  /** tip の手前で縁が曲がる点 */
  shoulderA?: Point;
  shoulderB?: Point;
}

/** a の左回り側の縁と、そこから gap だけ回った b の右回り側の縁をつなぐ */
function connect(a: Arm, b: Arm, gap: number): Boundary {
  const p = a.path[0]!;
  const widest = Math.max(a.halfWidth, b.halfWidth);
  const [footA, footB] = [footOf(a, 1), footOf(b, -1)];
  const bevel = { tip: middle(footA, footB), shoulderA: footA, shoulderB: footB };
  if (Math.abs(gap - Math.PI) < ANGLE_EPSILON) return bevel;

  if (gap < Math.PI) {
    const tip = edgeIntersection(
      p,
      edgePoints(a, 1, widest),
      edgePoints(b, -1, widest),
    );
    if (tip) return { tip };
    // ほぼ一直線で太さが違うと交点が遠くなる。鋭角で遠い場合は重ねるだけでよい
    return gap > (Math.PI * 2) / 3 ? bevel : { tip: null };
  }

  const sine = cross({ x: 0, y: 0 }, a.direction, b.direction);
  const isParallel = Math.abs(sine) < ANGLE_EPSILON;
  const t = isParallel
    ? 0
    : ((footB.x - footA.x) * b.direction.y - (footB.y - footA.y) * b.direction.x) / sine;
  const miter = add(footA, a.direction, t);
  const reach = isParallel ? Infinity : distance(p, miter);
  if (reach <= widest * MITER_LIMIT) return { tip: miter };
  if (gap < (Math.PI * 5) / 3) return bevel;

  // 鋭すぎる角は途中で平らに切る。角度が 0 に近づくほど短くし、急に形が変わらないようにする
  const outward = isParallel ? { x: -a.direction.x, y: -a.direction.y } : unit(p, miter);
  const length = widest * (1 + (MITER_LIMIT - 1) * ((widest * MITER_LIMIT) / reach));
  const cut = (foot: Point, direction: Point) => {
    const height = dot({ x: foot.x - p.x, y: foot.y - p.y }, outward);
    return add(foot, direction, (length - height) / dot(direction, outward));
  };
  return {
    tip: add(p, outward, length),
    shoulderA: cut(footA, a.direction),
    shoulderB: cut(footB, b.direction),
  };
}

const nibKey = ({ nib, isCircle }: Arm): string =>
  !isCircle && nib.type === 'CM' && nib.widthMode === 'angled'
    ? `${nib.widthMm},${nib.thicknessMm},${nib.angleDeg % 180}`
    : '';

/** 円は太さの出し方が違うので含めない。全て同じ持ち方のペン先なら、端の形が揃っているので手を加えない */
const sharesNib = (arms: readonly Arm[]): boolean => {
  const key = nibKey(arms[0]!);
  return key !== '' && arms.every((arm) => nibKey(arm) === key);
};

/** arm の片側の切り口。縁の側から点へ向かう順 */
function capSide(
  arm: Arm,
  neighbour: Arm,
  side: 1 | -1,
  tip: Point | null,
  shoulder: Point | undefined,
): Point[] {
  if (!tip) return [footOf(arm, side)];
  const points = shoulder ? [shoulder, tip] : [tip];
  // 不透明どうしなら、下になる線を少し延ばして重ねる。透過インクでは重なりが濃く見えるので接するだけ
  const isBelow = neighbour.end !== null && arm.stroke <= neighbour.stroke;
  if (isBelow && arm.inkMode === 'flat' && neighbour.inkMode === 'flat') {
    points.push(
      add(tip, neighbour.direction, OVERLAP),
      add(arm.path[0]!, neighbour.direction, OVERLAP),
    );
  }
  return points;
}

/** 各ストロークの端の形を求める。整える必要のない端は含まない。 */
export function resolveJoints(strokes: readonly JointStroke[], unitMm: number): StrokeEnds[] {
  const result: StrokeEnds[] = strokes.map(() => ({}));
  const groups = new Map<string, Arm[]>();
  strokes.forEach((stroke, i) => {
    if (stroke.nib.type !== 'CM') return; // M ニブの端は丸いので、そのままで滑らかにつながる
    if (stroke.geometry.kind === 'circle') return; // 端がない
    const { points } = flatPath(stroke.geometry);
    if (points.length < 2) return;
    for (const end of ['start', 'finish'] as const) {
      const path = end === 'start' ? points : points.toReversed();
      const key = `${path[0]!.x.toFixed(3)},${path[0]!.y.toFixed(3)}`;
      const arms = groups.get(key) ?? [];
      arms.push(createArm(stroke, i, end, path, unitMm));
      groups.set(key, arms);
    }
  });

  for (const ends of groups.values()) {
    const p = ends[0]!.path[0]!;
    const passing = strokes.flatMap((stroke, i) =>
      pathsThrough(p, flatPath(stroke.geometry))
        .filter((path) => path.length > 1)
        .map((path) => createArm(stroke, i, null, path, unitMm)),
    );
    const arms = [...ends, ...passing].sort((a, b) => a.angle - b.angle);
    if (arms.length < 2 || sharesNib(arms)) continue;

    const caps = arms.map((): EndCap => ({ ccw: [], cw: [], apex: p }));
    arms.forEach((a, i) => {
      const next = (i + 1) % arms.length;
      const b = arms[next]!;
      const gap = b.angle - a.angle + (next === 0 ? Math.PI * 2 : 0);
      const { tip, shoulderA, shoulderB } = connect(a, b, gap);
      caps[i]!.ccw = capSide(a, b, 1, tip, shoulderA);
      caps[next]!.cw = capSide(b, a, -1, tip, shoulderB);
    });
    arms.forEach((arm, i) => {
      if (arm.end === null) return;
      const previous = arms.at(i - 1)!;
      const next = arms[(i + 1) % arms.length]!;
      const cap = caps[i]!;
      // 透過インクの線が別の線の途中に当たるときは、重ならないよう手前の縁で止める
      const stopsAtEdge =
        arm.inkMode === 'translucent' &&
        previous.end === null &&
        next.end === null &&
        previous.stroke === next.stroke;
      result[arm.stroke]![arm.end] = stopsAtEdge ? { ...cap, apex: null } : cap;
    });
  }
  return result;
}
