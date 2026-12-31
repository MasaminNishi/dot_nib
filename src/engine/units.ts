import type { GridConfig, Point } from '../types/document';

/** 1 グリッド単位あたりの SVG ユニット数 */
export const UNIT_SCALE = 70;

export const toSvgPoint = (p: Point): Point => ({ x: p.x * UNIT_SCALE, y: p.y * UNIT_SCALE });

export const mmToSvg = (mm: number, unitMm: number): number => mm * (UNIT_SCALE / unitMm);

/** 小数点以下 2 桁に丸め、末尾ゼロと負のゼロを除く */
export const formatNumber = (n: number): string => String(Number(n.toFixed(2)) + 0);

export const formatPoint = (p: Point): string => `${formatNumber(p.x)} ${formatNumber(p.y)}`;

/** 最寄りのスナップ点（グリッド範囲内）を返す */
export function snapToGrid(
  p: Point,
  grid: Pick<GridConfig, 'cols' | 'rows' | 'subdivisions'>,
): Point {
  const snap = (value: number, max: number) =>
    Math.min(max, Math.max(0, Math.round(value * grid.subdivisions) / grid.subdivisions));
  return { x: snap(p.x, grid.cols), y: snap(p.y, grid.rows) };
}
