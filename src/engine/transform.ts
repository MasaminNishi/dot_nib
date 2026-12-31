import type { GeometryData, GridConfig, NibConfig, Point } from '../types/document';
import { distance } from './geometry';

/** グリッドを保つ直交変換（90° 単位の回転と反転）の行列 [[a, b], [c, d]] */
export interface Matrix {
  a: number;
  b: number;
  c: number;
  d: number;
}

export const IDENTITY: Matrix = { a: 1, b: 0, c: 0, d: 1 };
export const FLIP_X: Matrix = { a: -1, b: 0, c: 0, d: 1 };
export const FLIP_Y: Matrix = { a: 1, b: 0, c: 0, d: -1 };
/** 画面上で時計回りの 90° 回転 */
export const ROTATE_90: Matrix = { a: 0, b: -1, c: 1, d: 0 };
const ROTATE_180: Matrix = { a: -1, b: 0, c: 0, d: -1 };
const ROTATE_270: Matrix = { a: 0, b: 1, c: -1, d: 0 };
const DIAGONAL: Matrix = { a: 0, b: 1, c: 1, d: 0 };
const ANTI_DIAGONAL: Matrix = { a: 0, b: -1, c: -1, d: 0 };

export type SymmetryMode =
  | 'none'
  | 'mirror-x'
  | 'mirror-y'
  | 'mirror-xy'
  | 'rotate-4'
  | 'kaleidoscope-8';

/** 各モードで複製に使う変換。先頭は必ず恒等変換 */
const SYMMETRY_MATRICES: Record<SymmetryMode, readonly Matrix[]> = {
  none: [IDENTITY],
  'mirror-x': [IDENTITY, FLIP_X],
  'mirror-y': [IDENTITY, FLIP_Y],
  'mirror-xy': [IDENTITY, FLIP_X, ROTATE_180, FLIP_Y],
  'rotate-4': [IDENTITY, ROTATE_90, ROTATE_180, ROTATE_270],
  'kaleidoscope-8': [
    IDENTITY, ROTATE_90, ROTATE_180, ROTATE_270, FLIP_X, FLIP_Y, DIAGONAL, ANTI_DIAGONAL,
  ],
};

export interface SymmetrySettings {
  mode: SymmetryMode;
  /** null ならキャンバス中心 */
  center: Point | null;
  /** true: ニブ角も変換する（幾何学的対称）, false: 元の角度のまま（アナログ再現） */
  transformNibAngle: boolean;
}

export const gridCenter = (grid: Pick<GridConfig, 'cols' | 'rows'>): Point => ({
  x: grid.cols / 2,
  y: grid.rows / 2,
});

/** 中心パスを定義する全ての点に関数を適用する */
export function mapPoints(geometry: GeometryData, f: (p: Point) => Point): GeometryData {
  if (geometry.kind === 'circle')
    return { ...geometry, center: f(geometry.center), rim: f(geometry.rim) };
  const ends = { p0: f(geometry.p0), p1: f(geometry.p1) };
  switch (geometry.kind) {
    case 'line':
    case 'arc':
      return { ...geometry, ...ends };
    case 'quad':
      return { ...geometry, ...ends, cp: f(geometry.cp) };
    case 'cubic':
      return { ...geometry, ...ends, cp1: f(geometry.cp1), cp2: f(geometry.cp2) };
  }
}

export const translateGeometry = (geometry: GeometryData, delta: Point): GeometryData =>
  mapPoints(geometry, (p) => ({ x: p.x + delta.x, y: p.y + delta.y }));

export function transformGeometry(geometry: GeometryData, m: Matrix, center: Point): GeometryData {
  const mapped = mapPoints(geometry, ({ x, y }) => {
    const dx = x - center.x;
    const dy = y - center.y;
    return { x: center.x + m.a * dx + m.b * dy, y: center.y + m.c * dx + m.d * dy };
  });
  const mirrored = m.a * m.d - m.b * m.c < 0;
  return mapped.kind === 'arc' && mirrored ? { ...mapped, sweep: !mapped.sweep } : mapped;
}

export function transformNib(nib: NibConfig, m: Matrix): NibConfig {
  if (nib.type === 'M') return nib;
  const theta = (nib.angleDeg * Math.PI) / 180;
  const x = m.a * Math.cos(theta) + m.b * Math.sin(theta);
  const y = m.c * Math.cos(theta) + m.d * Math.sin(theta);
  // ペン先は 180° 回すと同じ形になるので [0, 180) に揃える
  const degrees = Math.round(((Math.atan2(y, x) * 180) / Math.PI) * 1e6) / 1e6;
  return { ...nib, angleDeg: (degrees + 360) % 180 };
}

function reverseGeometry(geometry: GeometryData): GeometryData {
  if (geometry.kind === 'circle') return geometry;
  const ends = { p0: geometry.p1, p1: geometry.p0 };
  switch (geometry.kind) {
    case 'line':
    case 'quad':
      return { ...geometry, ...ends };
    case 'cubic':
      return { ...geometry, ...ends, cp1: geometry.cp2, cp2: geometry.cp1 };
    case 'arc':
      return { ...geometry, ...ends, sweep: !geometry.sweep };
  }
}

interface Styled {
  geometry: GeometryData;
  nib: NibConfig;
}

/** 円周上のどの点で半径を決めても同じ円なので、rim の向きを揃える */
function normalizeCircle(geometry: GeometryData): GeometryData {
  if (geometry.kind !== 'circle') return geometry;
  const { center, rim } = geometry;
  const radius = Number(distance(center, rim).toFixed(6));
  return { ...geometry, rim: { x: center.x + radius, y: center.y } };
}

/** 描く向きを無視して、同じ見た目になるストロークに同じ値を返す */
const shapeKey = ({ geometry: original, nib }: Styled): string => {
  const geometry = normalizeCircle(original);
  const keys = [JSON.stringify(geometry), JSON.stringify(reverseGeometry(geometry))].sort();
  // 太さが一定のニブでは、角度が違っても見た目は同じ
  const ignoresAngle = nib.type === 'CM' && nib.widthMode !== 'angled';
  return keys[0]! + JSON.stringify(ignoresAngle ? { ...nib, angleDeg: 0 } : nib);
};

/** 対称描画の複製一式（元のストロークが先頭）。対称軸上で重なる複製は除く。 */
export function applySymmetry(
  stroke: Styled,
  { mode, transformNibAngle }: SymmetrySettings,
  center: Point,
): Styled[] {
  const seen = new Set<string>();
  return SYMMETRY_MATRICES[mode]
    .map((m) => ({
      geometry: transformGeometry(stroke.geometry, m, center),
      nib: transformNibAngle ? transformNib(stroke.nib, m) : stroke.nib,
    }))
    .filter((copy) => {
      const key = shapeKey(copy);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
