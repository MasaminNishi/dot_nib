import type { BackgroundConfig, DocumentState, GridConfig, StrokeObject } from '../types/document';
import { resolveJoints } from './joints';
import { buildStrokeShape, strokeBounds, type Bounds, type ShapeOptions } from './nibStroke';
import { formatNumber, UNIT_SCALE } from './units';

export const PAPER_COLOR = '#FAF9F5';
export const INK_OPACITY = 0.85;

/** ノートの罫線とドットの見た目。エディタ表示と書き出しで共用する */
export const GRID_STYLE = {
  line: { color: '#a9b8cc', opacity: 0.5, width: 1 },
  dot: { color: '#7f93ad', radius: 2.5 },
};

export type CropShape = 'none' | 'rounded' | 'circle';

export interface SvgExportOptions {
  /** canvas: キャンバス全体, content: 描いた範囲に合わせる */
  area: 'canvas' | 'content';
  /** area が content のときの余白（グリッド単位） */
  padding: number;
  /** area が content のとき、短辺を広げて正方形にする */
  square: boolean;
  includeBackground: boolean;
  /** 表示中の罫線・ドットを含める */
  includeGrid: boolean;
  crop: CropShape;
  /** 太さが一定の線も塗りつぶしパスに変換する */
  outline: boolean;
  /** パス座標の小数点以下の桁数 */
  decimals: number;
  /** 長辺のピクセル数。null なら width / height を付けない */
  size: number | null;
}

export const DEFAULT_EXPORT_OPTIONS: SvgExportOptions = {
  area: 'canvas',
  padding: 1,
  square: true,
  includeBackground: false,
  includeGrid: false,
  crop: 'none',
  outline: false,
  decimals: 2,
  size: null,
};

/** 背景の塗り色。透明なら null */
export function backgroundFill(background: BackgroundConfig): string | null {
  switch (background.type) {
    case 'transparent':
      return null;
    case 'paper':
      return PAPER_COLOR;
    case 'solid':
      return background.color;
  }
}

/** 書き出す範囲（SVG 座標） */
export function exportBounds(
  doc: DocumentState,
  { area, padding, square }: Pick<SvgExportOptions, 'area' | 'padding' | 'square'>,
): Bounds {
  const canvas = {
    x: 0,
    y: 0,
    width: doc.grid.cols * UNIT_SCALE,
    height: doc.grid.rows * UNIT_SCALE,
  };
  const content = area === 'content' ? strokeBounds(doc.strokes, doc.grid.unitMm, resolveJoints(doc.strokes, doc.grid.unitMm)) : null;
  if (!content) return canvas;
  const longest = Math.max(content.width, content.height);
  const width = (square ? longest : content.width) + padding * UNIT_SCALE * 2;
  const height = (square ? longest : content.height) + padding * UNIT_SCALE * 2;
  return {
    x: content.x + (content.width - width) / 2,
    y: content.y + (content.height - height) / 2,
    width,
    height,
  };
}

/** 長辺を size に合わせたピクセル寸法 */
export function pixelSize({ width, height }: Bounds, size: number) {
  const scale = size / Math.max(width, height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

type Attributes = Record<string, string | number>;

const escapeAttr = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const attributes = (attrs: Attributes): string =>
  Object.entries(attrs)
    .map(([name, v]) => ` ${name}="${typeof v === 'number' ? formatNumber(v) : escapeAttr(v)}"`)
    .join('');

const element = (name: string, attrs: Attributes): string => `<${name}${attributes(attrs)}/>`;

function strokeToSvg(
  stroke: StrokeObject,
  unitMm: number,
  options: ShapeOptions,
): string {
  const shape = buildStrokeShape(stroke, unitMm, options);
  const translucent = stroke.inkMode === 'translucent';
  const blend: Attributes = translucent ? { style: 'mix-blend-mode:multiply' } : {};
  return shape.kind === 'stroke'
    ? element('path', {
        d: shape.d,
        fill: 'none',
        stroke: stroke.color,
        'stroke-width': shape.strokeWidth,
        'stroke-linecap': shape.linecap,
        'stroke-linejoin': 'round',
        ...(translucent ? { 'stroke-opacity': INK_OPACITY } : {}),
        ...blend,
      })
    : element('path', {
        d: shape.d,
        fill: stroke.color,
        'fill-rule': 'nonzero',
        ...(translucent ? { 'fill-opacity': INK_OPACITY } : {}),
        ...blend,
      });
}

function gridToSvg({ cols, rows, showRuledLines, showDots }: GridConfig): string[] {
  const { line, dot } = GRID_STYLE;
  const right = cols * UNIT_SCALE;
  const result: string[] = [];
  if (showRuledLines) {
    const d = Array.from({ length: rows + 1 }, (_, y) => `M0 ${y * UNIT_SCALE}H${right}`).join('');
    result.push(
      element('path', {
        d,
        fill: 'none',
        stroke: line.color,
        'stroke-opacity': line.opacity,
        'stroke-width': line.width,
      }),
    );
  }
  if (showDots) {
    // 長さ 0 の線に丸い端を付けて点にすると、円を並べるより大幅に小さくなる
    const d = Array.from({ length: rows + 1 }, (_, y) =>
      Array.from({ length: cols + 1 }, (_, x) => `M${x * UNIT_SCALE} ${y * UNIT_SCALE}h0`).join(''),
    ).join('');
    result.push(
      element('path', {
        d,
        fill: 'none',
        stroke: dot.color,
        'stroke-width': dot.radius * 2,
        'stroke-linecap': 'round',
      }),
    );
  }
  return result;
}

const CROP_ID = 'dotnib-crop';
/** 角丸の半径（短辺に対する比率） */
const CORNER_RATIO = 0.18;

function cropToSvg(crop: Exclude<CropShape, 'none'>, bounds: Bounds): string {
  const { x, y, width, height } = bounds;
  const shortest = Math.min(width, height);
  const shape =
    crop === 'circle'
      ? element('circle', { cx: x + width / 2, cy: y + height / 2, r: shortest / 2 })
      : element('rect', { x, y, width, height, rx: shortest * CORNER_RATIO });
  return `<clipPath id="${CROP_ID}">${shape}</clipPath>`;
}

/** DocumentState からクリーンな SVG 文字列を組み立てる */
export function exportSvg(doc: DocumentState, overrides: Partial<SvgExportOptions> = {}): string {
  const options = { ...DEFAULT_EXPORT_OPTIONS, ...overrides };
  const bounds = exportBounds(doc, options);
  const { x, y, width, height } = bounds;
  const fill = options.includeBackground ? backgroundFill(doc.background) : null;
  const joints = resolveJoints(doc.strokes, doc.grid.unitMm);
  const body = [
    ...(fill ? [element('rect', { ...(x || y ? { x, y } : {}), width, height, fill })] : []),
    ...(options.includeGrid ? gridToSvg(doc.grid) : []),
    ...doc.strokes.map((stroke, i) =>
      strokeToSvg(stroke, doc.grid.unitMm, { ...options, ends: joints[i] }),
    ),
  ];
  const content =
    options.crop === 'none'
      ? body
      : [
          cropToSvg(options.crop, bounds),
          `<g clip-path="url(#${CROP_ID})">`,
          ...body.map((line) => `  ${line}`),
          '</g>',
        ];
  const root = attributes({
    xmlns: 'http://www.w3.org/2000/svg',
    viewBox: [x, y, width, height].map((n) => formatNumber(n)).join(' '),
    ...(options.size === null ? {} : pixelSize(bounds, options.size)),
    // 埋め込み先のページの背景とまで乗算されないようにする
    ...(doc.strokes.some((s) => s.inkMode === 'translucent') ? { style: 'isolation:isolate' } : {}),
  });
  return [`<svg${root}>`, ...content.map((line) => `  ${line}`), '</svg>', ''].join('\n');
}
