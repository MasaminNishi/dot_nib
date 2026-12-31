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
    showCircleGuide: true,
    showMarginGuide: true,
  },
  background: { type: 'paper', color: '#ffffff' },
  strokes: [
    {
      id: 'a',
      geometry: { kind: 'line', p0: { x: 0, y: 0 }, p1: { x: 2, y: 0 } },
      nib: { type: 'M', widthMm: 0.55 },
      color: '#1f2a44',
      inkMode: 'flat',
    },
    {
      id: 'b',
      geometry: { kind: 'line', p0: { x: 1, y: 1 }, p1: { x: 1, y: 3 } },
      nib: { type: 'CM', widthMm: 1.1, thicknessMm: 0.22, angleDeg: 0, widthMode: 'angled' },
      color: '#1f2a44',
      inkMode: 'flat',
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

  it('描いた範囲に合わせ、正方形にもできる', () => {
    // a は半径 2.75 の線、b は幅 11 × 厚み 2.2 の矩形を掃引したもの
    const viewBox = (options: Parameters<typeof exportSvg>[1]) =>
      /viewBox="([^"]*)"/.exec(exportSvg(doc, { area: 'content', ...options }))?.[1];
    expect(viewBox({ padding: 0, square: false })).toBe('-2.75 -2.75 145.5 213.85');
    expect(viewBox({ padding: 1, square: true })).toBe('-106.93 -72.75 353.85 353.85');
    const empty = { ...doc, strokes: [] };
    expect(exportSvg(empty, { area: 'content' })).toContain('viewBox="0 0 1120 560"');
  });

  it('透過インクは乗算で出力し、外側の背景とは混ざらないようにする', () => {
    const svg = exportSvg({
      ...doc,
      strokes: doc.strokes.map((s) => ({ ...s, inkMode: 'translucent' })),
    });
    expect(svg).toContain('stroke-opacity="0.85" style="mix-blend-mode:multiply"');
    expect(svg).toContain('fill-opacity="0.85" style="mix-blend-mode:multiply"');
    expect(svg).toContain('style="isolation:isolate"');
  });

  it('切り抜き・寸法・罫線を指定できる', () => {
    const svg = exportSvg(doc, { crop: 'circle', size: 512, includeGrid: true });
    expect(svg).toContain('<clipPath id="dotnib-crop"><circle cx="560" cy="280" r="280"/></clipPath>');
    expect(svg).toContain('width="512" height="256"');
    expect(svg).toContain('M0 0H1120');
    expect(svg).toContain('M1120 560h0');
  });

  it('アウトライン化すると stroke を使わない', () => {
    expect(exportSvg(doc, { outline: true })).not.toContain('stroke');
  });

  it('座標の桁数を変えられる', () => {
    expect(exportSvg(doc, { decimals: 0 })).toContain('d="M65 69L76 69L76 211L65 211Z"');
  });
});
