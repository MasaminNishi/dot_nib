import type { BackgroundConfig, DocumentState, StrokeObject } from '../types/document';
import { buildStrokeShape } from './nibStroke';
import { formatNumber, UNIT_SCALE } from './units';

export const PAPER_COLOR = '#FAF9F5';

export interface SvgExportOptions {
  /** ドキュメントの背景設定を出力に含める */
  includeBackground: boolean;
}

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

const escapeAttr = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function strokeToSvg(stroke: StrokeObject, unitMm: number): string {
  const shape = buildStrokeShape(stroke, unitMm);
  const color = escapeAttr(stroke.color);
  return shape.kind === 'stroke'
    ? `<path d="${shape.d}" fill="none" stroke="${color}" stroke-width="${shape.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<path d="${shape.d}" fill="${color}" fill-rule="nonzero"/>`;
}

/** DocumentState からクリーンな SVG 文字列を組み立てる */
export function exportSvg(doc: DocumentState, options: SvgExportOptions): string {
  const width = formatNumber(doc.grid.cols * UNIT_SCALE);
  const height = formatNumber(doc.grid.rows * UNIT_SCALE);
  const fill = options.includeBackground ? backgroundFill(doc.background) : null;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">`,
    ...(fill ? [`  <rect width="${width}" height="${height}" fill="${escapeAttr(fill)}"/>`] : []),
    ...doc.strokes.map((stroke) => `  ${strokeToSvg(stroke, doc.grid.unitMm)}`),
    '</svg>',
    '',
  ].join('\n');
}
