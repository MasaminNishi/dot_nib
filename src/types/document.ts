/** グリッド座標（1 unit = 7mm 相当）。スナップの設定により 0.5 / 0.25 刻みにもなる。 */
export interface Point {
  x: number;
  y: number;
}

export type NibType = 'M' | 'CM';

export interface MNibConfig {
  type: 'M';
  widthMm: number;
}

/**
 * angled: ペン先の角度と進行方向で太さが変わる,
 * thick / thin: 方向によらず常に幅 W / 厚み T の太さで描く
 */
export type WidthMode = 'angled' | 'thick' | 'thin';

export interface CMNibConfig {
  type: 'CM';
  /** ペン先の横幅 W */
  widthMm: number;
  /** ペン先の厚み T */
  thicknessMm: number;
  /** ニブ角 θ。水平右方向が 0°、SVG 座標系（Y 軸下向き）で測る */
  angleDeg: number;
  widthMode: WidthMode;
}

export type NibConfig = MNibConfig | CMNibConfig;

/** 中心パス。arc の largeArc / sweep は SVG の A コマンドと同じ意味。 */
export type GeometryData =
  | { kind: 'line'; p0: Point; p1: Point }
  | { kind: 'quad'; p0: Point; p1: Point; cp: Point }
  | { kind: 'cubic'; p0: Point; p1: Point; cp1: Point; cp2: Point }
  /** rim は円周上の点。中心との距離が半径になる */
  | { kind: 'circle'; center: Point; rim: Point }
  | {
      kind: 'arc';
      p0: Point;
      p1: Point;
      radiusGrid: number;
      largeArc: boolean;
      sweep: boolean;
    };

/** flat: 不透明, translucent: 半透明の乗算（重なりが濃くなる） */
export type InkMode = 'flat' | 'translucent';

export interface StrokeObject {
  id: string;
  geometry: GeometryData;
  nib: NibConfig;
  /** #rrggbb */
  color: string;
  inkMode: InkMode;
  /** 対称描画で同時に作られたストロークに共通の値 */
  groupId?: string;
}

export type Subdivisions = 1 | 2 | 4;

export interface GridConfig {
  cols: number;
  rows: number;
  unitMm: number;
  /** 1 マスを何分割した位置までスナップするか */
  subdivisions: Subdivisions;
  showRuledLines: boolean;
  showDots: boolean;
  /** 丸アイコンに切り抜かれる範囲（内接円）の表示 */
  showCircleGuide: boolean;
  /** 用紙の端から 1 マス内側の枠の表示 */
  showMarginGuide: boolean;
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
