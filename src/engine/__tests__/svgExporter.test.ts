import { describe, expect, it } from 'vitest';
import type { DocumentState } from '../../types/document';
import { exportSvg } from '../svgExporter';

const doc: DocumentState = {
  version: '1',
  grid: {
    cols: 16,
    rows: 8,
    unitMm: 7,
    subdivisions: 1,
    showRuledLines: true,
    showDots: true,
  },
  background: { type: 'paper', color: '#ffffff' },
  strokes: [
    {
      id: 'a',
      geometry: { kind: 'line', p0: { x: 0, y: 0 }, p1: { x: 2, y: 0 } },
      nib: { type: 'M', widthMm: 0.55 },
      color: '#1f2a44',
    },
    {
      id: 'b',
      geometry: { kind: 'line', p0: { x: 1, y: 1 }, p1: { x: 1, y: 3 } },
      nib: { type: 'CM', widthMm: 1.1, thicknessMm: 0.22, angleDeg: 0 },
      color: '#1f2a44',
    },
  ],
};

describe('exportSvg', () => {
  it('ストロークだけを含むクリーンな SVG を出力する', () => {
    expect(exportSvg(doc, { includeBackground: false })).toBe(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1120 560">
  <path d="M0 0L140 0" fill="none" stroke="#1f2a44" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M64.5 68.9L75.5 68.9L75.5 211.1L64.5 211.1Z" fill="#1f2a44" fill-rule="nonzero"/>
</svg>
`,
    );
  });

  it('背景は指定時のみ出力し、透明なら出力しない', () => {
    const options = { includeBackground: true };
    expect(exportSvg(doc, options)).toContain('<rect width="1120" height="560" fill="#FAF9F5"/>');
    const transparent: DocumentState = {
      ...doc,
      background: { type: 'transparent', color: '#ffffff' },
    };
    expect(exportSvg(transparent, options)).not.toContain('<rect');
  });

  it('属性値をエスケープする', () => {
    const malicious: DocumentState = {
      ...doc,
      strokes: [{ ...doc.strokes[0]!, color: '"/><script>' }],
    };
    expect(exportSvg(malicious, { includeBackground: false })).not.toContain('<script>');
  });
});
