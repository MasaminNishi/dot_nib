import type { GeometryData, Point } from '../types/document';
import { cross, distance } from './geometry';

export type DrawTool = 'line' | 'circle' | 'arc' | 'quad' | 'cubic';
/** quarter: 四分円, semi: 半円, three-point: 通過点を指定 */
export type ArcMode = 'quarter' | 'semi' | 'three-point';

export interface DrawMode {
  tool: DrawTool;
  arcMode: ArcMode;
  /** 四分円・半円の膨らみを反対側にする */
  arcFlipped: boolean;
}

/** ストロークの確定に必要なクリック数 */
export function requiredPoints({ tool, arcMode }: DrawMode): number {
  switch (tool) {
    case 'line':
    case 'circle':
      return 2;
    case 'arc':
      return arcMode === 'three-point' ? 3 : 2;
    case 'quad':
      return 3;
    case 'cubic':
      return 4;
  }
}

/** 始点・終点・通過点を通る円弧。3 点が一直線上なら直線になる。 */
export function arcThrough(p0: Point, p1: Point, through: Point): GeometryData {
  const area = cross(p0, p1, through); // 三角形の面積の 2 倍（符号付き）
  if (Math.abs(area) < 1e-9) return { kind: 'line', p0, p1 };
  const a = distance(p1, through);
  const b = distance(through, p0);
  const c = distance(p0, p1);
  return {
    kind: 'arc',
    p0,
    p1,
    radiusGrid: (a * b * c) / (2 * Math.abs(area)),
    // 通過点での角度が鋭角なら優弧
    largeArc: a * a + b * b - c * c > 1e-9,
    sweep: area < 0,
  };
}

/**
 * クリック順（始点, 終点, 制御点…）の点列から中心パスを作る。
 * 点が足りない間は、描画途中のプレビューに使える形を返す。
 */
export function geometryFromPoints(mode: DrawMode, points: readonly Point[]): GeometryData | null {
  const [p0, p1, p2, p3] = points;
  if (!p0 || !p1) return null;
  if (mode.tool === 'circle')
    return distance(p0, p1) > 0 ? { kind: 'circle', center: p0, rim: p1 } : null;
  if (mode.tool === 'arc' && mode.arcMode !== 'three-point' && distance(p0, p1) > 0) {
    return {
      kind: 'arc',
      p0,
      p1,
      radiusGrid: distance(p0, p1) / (mode.arcMode === 'quarter' ? Math.SQRT2 : 2),
      largeArc: false,
      sweep: !mode.arcFlipped,
    };
  }
  if (!p2) return { kind: 'line', p0, p1 };
  switch (mode.tool) {
    case 'arc':
      return arcThrough(p0, p1, p2);
    case 'quad':
      return { kind: 'quad', p0, p1, cp: p2 };
    case 'cubic':
      return { kind: 'cubic', p0, p1, cp1: p2, cp2: p3 ?? p2 };
    case 'line':
      return { kind: 'line', p0, p1 };
  }
}

/** 次の点として受け付けられるか。形が定まらなくなる重複点を弾く。 */
export function acceptsPoint(mode: DrawMode, points: readonly Point[], next: Point): boolean {
  if (points.length === 0 || mode.tool === 'line' || mode.tool === 'cubic') return true;
  if (points.length === 1 || mode.tool === 'arc') return points.every((p) => distance(p, next) > 0);
  return true;
}
