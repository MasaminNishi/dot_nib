import { describe, expect, it } from 'vitest';
import { convexHull } from '../geometry';
import { formatNumber, mmToSvg, snapToGrid } from '../units';

describe('convexHull', () => {
  it('内部の点・辺上の点・重複点を除く', () => {
    const hull = convexHull([
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 4 },
      { x: 0, y: 4 },
      { x: 2, y: 2 },
      { x: 2, y: 0 },
      { x: 4, y: 4 },
    ]);
    expect(hull).toEqual([
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 4 },
      { x: 0, y: 4 },
    ]);
  });
});

describe('units', () => {
  it('1mm は 10 SVG ユニット', () => {
    expect(mmToSvg(1.1, 7)).toBeCloseTo(11);
  });

  it.each([
    [1.005, '1'],
    [1.239, '1.24'],
    [2.5, '2.5'],
    [-0.001, '0'],
    [1120, '1120'],
  ])('formatNumber(%d) = %s', (input, expected) => {
    expect(formatNumber(input)).toBe(expected);
  });

  it('格子点・半マスへスナップし、範囲外は端に収める', () => {
    const grid = { cols: 16, rows: 8 };
    expect(snapToGrid({ x: 2.4, y: 2.6 }, { ...grid, subdivisions: 1 })).toEqual({ x: 2, y: 3 });
    expect(snapToGrid({ x: 2.4, y: 2.8 }, { ...grid, subdivisions: 2 })).toEqual({ x: 2.5, y: 3 });
    expect(snapToGrid({ x: 2.3, y: 2.9 }, { ...grid, subdivisions: 4 })).toEqual({ x: 2.25, y: 3 });
    expect(snapToGrid({ x: -3, y: 99 }, { ...grid, subdivisions: 1 })).toEqual({ x: 0, y: 8 });
  });
});
