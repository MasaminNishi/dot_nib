import { describe, expect, it } from 'vitest';
import type { CMNibConfig, Point } from '../../types/document';
import { buildStrokeShape, sweepLine } from '../nibStroke';

const cm = (angleDeg: number): CMNibConfig => ({
  type: 'CM',
  widthMm: 1.1,
  thicknessMm: 0.22,
  angleDeg,
  widthMode: 'angled',
});
const W = 11;
const T = 2.2;

const area = (points: Point[]): number =>
  Math.abs(
    points.reduce((sum, p, i) => {
      const q = points[(i + 1) % points.length]!;
      return sum + p.x * q.y - q.x * p.y;
    }, 0),
  ) / 2;

/** 進行方向 direction に直交する向きの線幅 */
const widthAcross = (points: Point[], directionDeg: number): number => {
  const a = (directionDeg * Math.PI) / 180;
  const projected = points.map((p) => -p.x * Math.sin(a) + p.y * Math.cos(a));
  return Math.max(...projected) - Math.min(...projected);
};

const lineAt = (directionDeg: number, length = 100): [Point, Point] => {
  const a = (directionDeg * Math.PI) / 180;
  return [
    { x: 0, y: 0 },
    { x: length * Math.cos(a), y: length * Math.sin(a) },
  ];
};

describe('sweepLine', () => {
  it('ニブ角 0° は縦線が太く横線が細い', () => {
    expect(widthAcross(sweepLine(...lineAt(90), cm(0), 7), 90)).toBeCloseTo(W);
    expect(widthAcross(sweepLine(...lineAt(0), cm(0), 7), 0)).toBeCloseTo(T);
  });

  it('全方向で理論上の線幅・面積（Minkowski 和）と一致する', () => {
    for (const theta of [0, 30, 45, 90, 135, 180]) {
      for (let direction = 0; direction < 360; direction += 15) {
        const diff = ((direction - theta) * Math.PI) / 180;
        const width = W * Math.abs(Math.sin(diff)) + T * Math.abs(Math.cos(diff));
        const outline = sweepLine(...lineAt(direction), cm(theta), 7);
        expect(widthAcross(outline, direction)).toBeCloseTo(width, 6);
        expect(area(outline)).toBeCloseTo(W * T + 100 * width, 4);
      }
    }
  });

  it('ペン先と平行・直交する線は 4 頂点、斜めの線は 6 頂点になる', () => {
    expect(sweepLine(...lineAt(45), cm(45), 7)).toHaveLength(4);
    expect(sweepLine(...lineAt(135), cm(45), 7)).toHaveLength(4);
    expect(sweepLine(...lineAt(0), cm(45), 7)).toHaveLength(6);
  });

  it('描く向きを逆にしても同じ輪郭になる', () => {
    const [p0, p1] = lineAt(20);
    expect(sweepLine(p1, p0, cm(45), 7)).toEqual(sweepLine(p0, p1, cm(45), 7));
  });

  it('ゼロ長はペン先矩形そのものになる', () => {
    const outline = sweepLine({ x: 5, y: 5 }, { x: 5, y: 5 }, cm(30), 7);
    expect(outline).toHaveLength(4);
    expect(area(outline)).toBeCloseTo(W * T);
  });
});

describe('buildStrokeShape', () => {
  const geometry = { kind: 'line', p0: { x: 1, y: 1 }, p1: { x: 1, y: 3 } } as const;

  it('M ニブは中心パスと線幅を返す', () => {
    expect(buildStrokeShape({ geometry, nib: { type: 'M', widthMm: 0.55 } }, 7)).toEqual({
      kind: 'stroke',
      d: 'M70 70L70 210',
      strokeWidth: '5.5',
      linecap: 'round',
    });
  });

  it('太さ一定の CM ニブは、方向によらず同じ太さで角ばった端になる', () => {
    const horizontal = { kind: 'line', p0: { x: 1, y: 1 }, p1: { x: 3, y: 1 } } as const;
    for (const g of [geometry, horizontal]) {
      const shape = (widthMode: 'thick' | 'thin') =>
        buildStrokeShape({ geometry: g, nib: { ...cm(45), widthMode } }, 7);
      expect(shape('thick')).toMatchObject({ kind: 'stroke', strokeWidth: '11', linecap: 'square' });
      expect(shape('thin')).toMatchObject({ kind: 'stroke', strokeWidth: '2.2', linecap: 'square' });
    }
    const outlined = buildStrokeShape(
      { geometry, nib: { ...cm(45), widthMode: 'thick' } },
      7,
      { outline: true },
    );
    // (70, 70)〜(70, 210) の線を、上下左右に 5.5 ずつ広げた長方形
    const numbers = outlined.d.match(/[\d.]+/g)!.map(Number);
    const xs = numbers.filter((_, i) => i % 2 === 0);
    const ys = numbers.filter((_, i) => i % 2 === 1);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([64.5, 75.5]);
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([64.5, 215.5]);
  });

  it('CM ニブはグリッドを中心とする閉じたパスを返す', () => {
    expect(buildStrokeShape({ geometry, nib: cm(0) }, 7)).toEqual({
      kind: 'fill',
      d: 'M64.5 68.9L75.5 68.9L75.5 211.1L64.5 211.1Z',
    });
  });
});
