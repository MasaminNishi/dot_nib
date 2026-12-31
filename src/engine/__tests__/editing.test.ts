import { describe, expect, it } from 'vitest';
import type { CMNibConfig, GeometryData, NibConfig, Point, StrokeObject } from '../../types/document';
import { createDocument, DocumentParseError, parseDocument, serializeDocument } from '../documentIO';
import { geometryHandles, moveHandle, strokeAt, strokesInRect, transformStrokes } from '../editing';
import { curveEvaluator, distance } from '../geometry';
import {
  applySymmetry,
  FLIP_X,
  ROTATE_90,
  transformGeometry,
  transformNib,
  type SymmetryMode,
} from '../transform';

const pt = (x: number, y: number): Point => ({ x, y });
const line = (p0: Point, p1: Point): GeometryData => ({ kind: 'line', p0, p1 });
const cm: CMNibConfig = { type: 'CM', widthMm: 1.1, thicknessMm: 0.22, angleDeg: 30, widthMode: 'angled' };
const arc: GeometryData = {
  kind: 'arc', p0: pt(1, 1), p1: pt(3, 3), radiusGrid: 2, largeArc: false, sweep: true,
};
const stroke = (id: string, geometry: GeometryData, nib: NibConfig = cm): StrokeObject => ({
  id, geometry, nib, color: '#000000', inkMode: 'flat',
});
const center = pt(8, 8);
const endsOf = ({ geometry }: StrokeObject): { p0: Point; p1: Point } => {
  if (geometry.kind === 'circle') throw new Error('円には端がない');
  return geometry;
};

describe('変換', () => {
  it('円弧を反転しても、弧全体が元の弧の鏡像になる', () => {
    const before = curveEvaluator(arc);
    const after = curveEvaluator(transformGeometry(arc, FLIP_X, center));
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      expect(distance(after(t), pt(16 - before(t).x, before(t).y))).toBeCloseTo(0);
    }
  });

  it('ニブ角を回転・反転する', () => {
    expect(transformNib(cm, ROTATE_90)).toMatchObject({ angleDeg: 120 });
    expect(transformNib(cm, FLIP_X)).toMatchObject({ angleDeg: 150 });
    expect(transformNib({ ...cm, angleDeg: 0 }, FLIP_X)).toMatchObject({ angleDeg: 0 });
  });
});

describe('applySymmetry', () => {
  const copies = (mode: SymmetryMode, geometry: GeometryData, transformNibAngle: boolean) =>
    applySymmetry({ geometry, nib: cm }, { mode, center: null, transformNibAngle }, center);

  it.each<[SymmetryMode, number]>([
    ['none', 1], ['mirror-x', 2], ['mirror-y', 2], ['mirror-xy', 4], ['rotate-4', 4], ['kaleidoscope-8', 8],
  ])('%s は %d 本になる', (mode, count) => {
    const result = copies(mode, line(pt(9, 2), pt(11, 3)), false);
    expect(result).toHaveLength(count);
    expect(result[0]!.geometry).toEqual(line(pt(9, 2), pt(11, 3)));
  });

  it('ニブ角の固定と追従を切り替える', () => {
    const angles = (follow: boolean) =>
      copies('rotate-4', arc, follow).map(({ nib }) => nib.type === 'CM' && nib.angleDeg);
    expect(angles(false)).toEqual([30, 30, 30, 30]);
    expect(angles(true)).toEqual([30, 120, 30, 120]);
  });

  it('太さ一定のニブは、軸上で角度だけが違う複製を作らない', () => {
    const nib: CMNibConfig = { ...cm, widthMode: 'thick' };
    const settings = { mode: 'mirror-x', center: null, transformNibAngle: true } as const;
    const onAxis = line(pt(8, 1), pt(8, 5));
    expect(applySymmetry({ geometry: onAxis, nib }, settings, center)).toHaveLength(1);
    expect(applySymmetry({ geometry: onAxis, nib: cm }, settings, center)).toHaveLength(2);
  });

  it('対称軸に重なる複製は作らない', () => {
    expect(copies('mirror-x', line(pt(8, 1), pt(8, 5)), false)).toHaveLength(1);
    expect(copies('mirror-x', line(pt(4, 1), pt(12, 1)), false)).toHaveLength(1);
    expect(copies('kaleidoscope-8', line(pt(8, 8), pt(8, 2)), false)).toHaveLength(4);
  });
});

describe('円', () => {
  const circle: GeometryData = { kind: 'circle', center: pt(8, 4), rim: pt(10, 5) };

  it('対称の軸や中心に重なる円は複製しない', () => {
    const count = (geometry: GeometryData, mode: SymmetryMode) =>
      applySymmetry(
        { geometry, nib: { ...cm, widthMode: 'thick' } },
        { mode, center: null, transformNibAngle: true },
        center,
      ).length;
    expect(count(circle, 'mirror-x')).toBe(1);
    expect(count(circle, 'kaleidoscope-8')).toBe(4);
    expect(count({ kind: 'circle', center, rim: pt(9, 10) }, 'kaleidoscope-8')).toBe(1);
  });

  it('中心を動かすと移動し、円周上の点を動かすと半径が変わる', () => {
    expect(moveHandle(circle, 'center', pt(3, 3))).toEqual({
      kind: 'circle', center: pt(3, 3), rim: pt(5, 4),
    });
    expect(moveHandle(circle, 'rim', pt(8, 1))).toEqual({ ...circle, rim: pt(8, 1) });
    expect(moveHandle(circle, 'rim', pt(8, 4))).toBe(circle);
  });

  it('保存して読み込める', () => {
    const doc = { ...createDocument(), strokes: [stroke('c', circle)] };
    expect(parseDocument(serializeDocument(doc))).toEqual(doc);
  });
});

describe('編集', () => {
  it('円弧の端点を動かしても弧の角度を保つ', () => {
    expect(moveHandle(arc, 'p1', pt(5, 5))).toMatchObject({ p1: pt(5, 5), radiusGrid: 4, sweep: true });
    expect(moveHandle(arc, 'p1', pt(1, 1))).toBe(arc);
  });

  it('円弧の通過点を動かす', () => {
    const moved = moveHandle(arc, 'through', pt(1, 3));
    const through = geometryHandles(moved).find((h) => h.key === 'through')!.point;
    expect(distance(through, pt(1, 3))).toBeCloseTo(0);
    expect(moveHandle(arc, 'through', pt(2, 2))).toBe(arc);
  });

  it('最前面のストロークを選び、離れた点では選ばない', () => {
    const strokes = [stroke('a', line(pt(0, 0), pt(4, 0))), stroke('b', line(pt(2, -2), pt(2, 2)))];
    expect(strokeAt(strokes, pt(2, 0), 7)?.id).toBe('b');
    expect(strokeAt(strokes, pt(1, 0.1), 7)?.id).toBe('a');
    expect(strokeAt(strokes, pt(1, 0.5), 7)).toBeUndefined();
    expect(strokeAt([stroke('dot', line(pt(1, 1), pt(1, 1)))], pt(1.1, 1), 7)?.id).toBe('dot');
  });

  it('矩形に全体が入るストロークを選ぶ', () => {
    const strokes = [stroke('in', arc), stroke('out', line(pt(2, 2), pt(9, 2)))];
    expect(strokesInRect(strokes, pt(4, 4), pt(0, 0)).map((s) => s.id)).toEqual(['in']);
  });

  it('90° 回転してもグリッドに乗り、4 回で元の形と大きさに戻る', () => {
    const original = [stroke('a', line(pt(1, 1), pt(4, 3)))];
    let rotated = original;
    for (let i = 0; i < 4; i++) {
      rotated = transformStrokes(rotated, ROTATE_90, true);
      const { p0, p1 } = endsOf(rotated[0]!);
      for (const v of [p0.x, p0.y, p1.x, p1.y]) expect(Number.isInteger(v)).toBe(true);
    }
    const { p0, p1 } = endsOf(rotated[0]!);
    expect([p1.x - p0.x, p1.y - p0.y]).toEqual([3, 2]);
    expect(rotated[0]!.nib).toEqual(cm);
  });

  it('1/4 マスの点は、回転後も 1/4 マスに乗る', () => {
    const [rotated] = transformStrokes(
      [stroke('a', line(pt(1, 1), pt(1.25, 3.5)))], ROTATE_90, true,
    );
    const { p0, p1 } = endsOf(rotated!);
    for (const v of [p0.x, p0.y, p1.x, p1.y]) expect(Number.isInteger(v * 4)).toBe(true);
  });
});

describe('JSON 入出力', () => {
  const doc = {
    ...createDocument(),
    strokes: [
      stroke('a', arc),
      { ...stroke('b', { kind: 'quad', p0: pt(0, 0), p1: pt(1, 0), cp: pt(0.5, 1) }), groupId: 'g' },
      stroke('c', { kind: 'cubic', p0: pt(0, 0), p1: pt(1, 0), cp1: pt(0, 1), cp2: pt(1, 1) }, { type: 'M', widthMm: 0.55 }),
      stroke('d', line(pt(0, 0), pt(1, 1))),
    ],
  };

  it('保存した内容をそのまま読み込める', () => {
    expect(parseDocument(serializeDocument(doc))).toEqual(doc);
  });

  it('後から追加した項目がない古いファイルも読み込める', () => {
    const { showCircleGuide: _c, showMarginGuide: _m, ...grid } = doc.grid;
    const strokes = doc.strokes.map(({ inkMode: _, nib, ...rest }) => {
      const { widthMode: _w, ...oldNib } = { widthMode: undefined, ...nib };
      return { ...rest, nib: oldNib };
    });
    expect(parseDocument(JSON.stringify({ ...doc, grid, strokes }))).toEqual(doc);
  });

  it.each([
    ['JSON でない', '{'],
    ['オブジェクトでない', '[]'],
    ['未知のバージョン', JSON.stringify({ ...doc, version: '99' })],
    ['色が不正', JSON.stringify({ ...doc, strokes: [{ ...doc.strokes[0], color: 'red' }] })],
    ['未知の図形', JSON.stringify({ ...doc, strokes: [{ ...doc.strokes[0], geometry: { kind: 'x', p0: pt(0, 0), p1: pt(0, 0) } }] })],
    ['巨大なグリッド', JSON.stringify({ ...doc, grid: { ...doc.grid, cols: 100000 } })],
    ['id の重複', JSON.stringify({ ...doc, strokes: [doc.strokes[0], doc.strokes[0]] })],
  ])('%sデータを拒否する', (_, text) => {
    expect(() => parseDocument(text)).toThrow(DocumentParseError);
  });
});
