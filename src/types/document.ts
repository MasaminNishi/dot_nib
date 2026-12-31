/** グリッド座標（1 unit = 7mm 相当）。半マススナップ時は 0.5 刻み。 */
export interface Point {
  x: number;
  y: number;
}

export type NibType = 'M' | 'CM';

export interface MNibConfig {
  type: 'M';
  widthMm: number;
}

export interface CMNibConfig {
  type: 'CM';
  /** ペン先の横幅 W */
  widthMm: number;
  /** ペン先の厚み T */
  thicknessMm: number;
  /** ニブ角 θ。水平右方向が 0°、SVG 座標系（Y 軸下向き）で測る */
  angleDeg: number;
}

export type NibConfig = MNibConfig | CMNibConfig;

/** 中心パス。Phase 2 で quad / cubic / arc を追加する。 */
export type GeometryData = { kind: 'line'; p0: Point; p1: Point };

export interface StrokeObject {
  id: string;
  geometry: GeometryData;
  nib: NibConfig;
  /** #rrggbb */
  color: string;
}

export interface GridConfig {
  cols: number;
  rows: number;
  unitMm: number;
  /** 1: 格子点のみ, 2: 半マス許容 */
  subdivisions: 1 | 2;
  showRuledLines: boolean;
  showDots: boolean;
}

export interface BackgroundConfig {
  type: 'transparent' | 'paper' | 'solid';
  /** type が solid のときの色 */
  color: string;
}

export interface DocumentState {
  version: string;
  grid: GridConfig;
  background: BackgroundConfig;
  strokes: StrokeObject[];
}
