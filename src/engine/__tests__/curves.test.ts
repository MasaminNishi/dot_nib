import { describe, expect, it } from 'vitest';
import type { CMNibConfig, GeometryData, NibConfig, Point } from '../../types/document';
import { arcThrough, geometryFromPoints, type DrawMode } from '../drawing';
import { curveEvaluator, distance, flattenGeometry } from '../geometry';
import { buildStrokeShape, strokeBounds } from '../nibStroke';
import { mmToSvg, toSvgPoint } from '../units';

const pt = (x: number, y: number): Point => ({ x, y });
const quarter: GeometryData = {
  kind: 'arc', p0: pt(0, 0), p1: pt(1, 1), radiusGrid: 1, largeArc: false, sweep: true,
};

const CURVES: Record<string, GeometryData> = {
  二次ベジェ: { kind: 'quad', p0: pt(0, 0), p1: pt(2, 0), cp: pt(1, 2) },
  折り返す二次ベジェ: { kind: 'quad', p0: pt(0, 0), p1: pt(1, 0), cp: pt(3, 0) },
  S字: { kind: 'cubic', p0: pt(0, 0), p1: pt(2, 2), cp1: pt(2, 0), cp2: pt(0, 2) },
  ループ: { kind: 'cubic', p0: pt(0, 2), p1: pt(2, 2), cp1: pt(4, 0), cp2: pt(-2, 0) },
  尖点: { kind: 'cubic', p0: pt(0, 2), p1: pt(2, 2), cp1: pt(2, 0), cp2: pt(0, 0) },
  始点と終点が同じ: { kind: 'cubic', p0: pt(1, 1), p1: pt(1, 1), cp1: pt(3, 0), cp2: pt(0, 3) },
  四分円: quarter,
  半円: { ...quarter, p1: pt(2, 0), sweep: false },
  優弧: { ...quarter, largeArc: true },
  小さな半円: { ...quarter, p1: pt(0.5, 0), radiusGrid: 0.25 },
};

const CIRCLE: GeometryData = { kind: 'circle', center: pt(1, 1), rim: pt(2, 1) };
/** 円には、ペン先の掃引とは別の描き方がある */
const CONSTANT_WIDTH_CURVES: Record<string, GeometryData> = {
  ...CURVES,
  円: CIRCLE,
  斜めに半径を取った円: { kind: 'circle', center: pt(1, 1), rim: pt(1.5, 1.5) },
};

const parsePolygon = (d: string): Point[] =>
  d.slice(1, -1).split('L').map((pair) => {
    const [x, y] = pair.split(' ').map(Number);
    return pt(x!, y!);
  });

const windingNumber = (p: Point, polygon: Point[]): number =>
  polygon.reduce((winding, a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    const side = (b.x - a.x) * (p.y - a.y) - (p.x - a.x) * (b.y - a.y);
    if (a.y <= p.y && b.y > p.y && side > 0) return winding + 1;
    if (a.y > p.y && b.y <= p.y && side < 0) return winding - 1;
    return winding;
  }, 0);

/** 出力パスの塗り範囲を、ペン先を曲線上に密に置いた正解と比較し、食い違う点を返す */
function mismatches(geometry: GeometryData, nib: NibConfig): string[] {
  const shape = buildStrokeShape({ geometry, nib }, 7, { outline: true });
  const polygon = parsePolygon(shape.d);
  const evaluate = curveEvaluator(geometry);
  const centers = Array.from({ length: 3001 }, (_, i) => toSvgPoint(evaluate(i / 3000)));
  const theta = ((nib.type === 'CM' ? nib.angleDeg : 0) * Math.PI) / 180;
  const [cos, sin] = [Math.cos(theta), Math.sin(theta)];
  const halfW = mmToSvg(nib.widthMm, 7) / 2;
  const halfT = nib.type === 'CM' ? mmToSvg(nib.thicknessMm, 7) / 2 : 0;
  const xs = polygon.map((p) => p.x);
  const ys = polygon.map((p) => p.y);
  const result: string[] = [];
  for (let x = Math.min(...xs) - 3; x < Math.max(...xs) + 3; x += 2.9) {
    for (let y = Math.min(...ys) - 3; y < Math.max(...ys) + 3; y += 2.9) {
      let depth = Infinity; // 負ならペン先の内側
      for (const c of centers) {
        if (nib.type === 'M') {
          depth = Math.min(depth, Math.hypot(x - c.x, y - c.y) - halfW);
          continue;
        }
        const u = Math.abs((x - c.x) * cos + (y - c.y) * sin) - halfW;
        const v = Math.abs((y - c.y) * cos - (x - c.x) * sin) - halfT;
        depth = Math.min(depth, Math.max(u, v));
      }
      if (Math.abs(depth) < 0.3) continue; // 境界付近は簡略化の誤差があるため除く
      const filled = windingNumber(pt(x, y), polygon) !== 0;
      if (filled !== depth < 0) result.push(`(${x.toFixed(1)}, ${y.toFixed(1)}) filled=${filled}`);
    }
  }
  return result;
}

describe('CM ニブの曲線掃引', () => {
  describe.each(Object.entries(CURVES))('%s', (_, geometry) => {
    it.each([0, 45, 90, 120])('ニブ角 %d° で掃引範囲と一致する', (angleDeg) => {
      expect(mismatches(geometry, { type: 'CM', widthMm: 1.1, thicknessMm: 0.22, angleDeg, widthMode: 'angled' })).toEqual([]);
    });

    it('曲率半径より太いペン先でも白抜け・はみ出しがない', () => {
      expect(mismatches(geometry, { type: 'CM', widthMm: 5, thicknessMm: 1, angleDeg: 30, widthMode: 'angled' })).toEqual([]);
    });
  });

  it.each(Object.entries(CONSTANT_WIDTH_CURVES))('M ニブのアウトライン化: %s', (_, geometry) => {
    expect(mismatches(geometry, { type: 'M', widthMm: 0.55 })).toEqual([]);
    expect(mismatches(geometry, { type: 'M', widthMm: 3 })).toEqual([]);
  });

  it.each(Object.entries(CONSTANT_WIDTH_CURVES))('太さ一定の CM ニブのアウトライン化: %s', (_, geometry) => {
    // 端の角形キャップを除けば、直径が同じ丸ペンの掃引範囲と一致する
    for (const widthMode of ['thick', 'thin'] as const) {
      const nib: CMNibConfig = { type: 'CM', widthMm: 3, thicknessMm: 0.4, angleDeg: 30, widthMode };
      const half = (widthMode === 'thick' ? 30 : 4) / 2;
      const { d } = buildStrokeShape({ geometry, nib }, 7, { outline: true });
      const polygon = parsePolygon(d);
      const path = flattenGeometry(geometry);
      const xs = polygon.map((p) => p.x);
      const ys = polygon.map((p) => p.y);
      const wrong: string[] = [];
      for (let x = Math.min(...xs) - 3; x < Math.max(...xs) + 3; x += 2.9) {
        for (let y = Math.min(...ys) - 3; y < Math.max(...ys) + 3; y += 2.9) {
          const p = pt(x, y);
          const depth = Math.min(...path.map((c) => distance(p, c))) - half;
          const filled = windingNumber(p, polygon) !== 0;
          const nearEnd =
            Math.min(distance(p, path[0]!), distance(p, path.at(-1)!)) < half * Math.SQRT2 + 0.3;
          // サンプル間隔（最大 4.4）の分だけ、点までの距離は実際より大きく出る
          if (depth < -0.3 && !filled) wrong.push(`欠け (${x}, ${y})`);
          if (depth > 1.5 && filled && !nearEnd) wrong.push(`はみ出し (${x}, ${y})`);
        }
      }
      expect(wrong).toEqual([]);
    }
  });

  it('太さ一定の円は、継ぎ目がはみ出さない円環になる', () => {
    const nib: CMNibConfig = {
      type: 'CM', widthMm: 3, thicknessMm: 0.4, angleDeg: 30, widthMode: 'thick',
    };
    const geometry = CIRCLE;
    const { d } = buildStrokeShape({ geometry, nib }, 7, { outline: true });
    for (const p of parsePolygon(d)) {
      // 継ぎ目の点は塗りの内側に隠れてよいが、円環の外に出てはいけない
      expect(Math.abs(distance(p, pt(70, 70)) - 70)).toBeLessThan(15.1);
    }
  });

  it('描画範囲は輪郭の外接矩形と一致する', () => {
    for (const geometry of Object.values(CURVES)) {
      const nib: CMNibConfig = { type: 'CM', widthMm: 3, thicknessMm: 0.4, angleDeg: 30, widthMode: 'angled' };
      const polygon = parsePolygon(buildStrokeShape({ geometry, nib }, 7).d);
      const bounds = strokeBounds([{ geometry, nib }], 7)!;
      const xs = polygon.map((p) => p.x);
      const ys = polygon.map((p) => p.y);
      expect(Math.abs(bounds.x - Math.min(...xs))).toBeLessThan(0.2);
      expect(Math.abs(bounds.x + bounds.width - Math.max(...xs))).toBeLessThan(0.2);
      expect(Math.abs(bounds.y - Math.min(...ys))).toBeLessThan(0.2);
      expect(Math.abs(bounds.y + bounds.height - Math.max(...ys))).toBeLessThan(0.2);
    }
  });

  it('輪郭の頂点数を抑える', () => {
    const nib: CMNibConfig = { type: 'CM', widthMm: 1.1, thicknessMm: 0.22, angleDeg: 45, widthMode: 'angled' };
    const large: GeometryData = { ...quarter, p1: pt(8, 8), radiusGrid: 8 };
    // 許容誤差 0.15 で必要な理論値は左右合わせて約 70。簡略化前は 400 点以上ある。
    expect(parsePolygon(buildStrokeShape({ geometry: large, nib }, 7).d).length).toBeLessThan(150);
  });

  it('全ての点が重なる曲線は点打ちになる', () => {
    const p = pt(1, 1);
    const shape = buildStrokeShape(
      {
        geometry: { kind: 'cubic', p0: p, p1: p, cp1: p, cp2: p },
        nib: { type: 'CM', widthMm: 1.1, thicknessMm: 0.22, angleDeg: 0, widthMode: 'angled' },
      },
      7,
    );
    expect(parsePolygon(shape.d)).toHaveLength(4);
  });
});

describe('太さが変化する円', () => {
  const nib: CMNibConfig = {
    type: 'CM', widthMm: 1.1, thicknessMm: 0.22, angleDeg: 0, widthMode: 'angled',
  };
  const circle = (radius: number): GeometryData => ({
    kind: 'circle', center: pt(1, 1), rim: pt(1 + radius, 1),
  });
  /** 出力した楕円の半径 [外側の幅方向, 外側の直交方向, 内側…] */
  const radii = (radius: number, patch: Partial<CMNibConfig> = {}) => {
    const { d } = buildStrokeShape({ geometry: circle(radius), nib: { ...nib, ...patch } }, 7);
    return [...d.matchAll(/A([\d.]+) ([\d.]+)/g)]
      .filter((_, i) => i % 2 === 0)
      .flatMap((m) => [Number(m[1]), Number(m[2])]);
  };

  it('大きい円は設定どおりの太幅・細幅になる', () => {
    expect(radii(1)).toEqual([75.5, 71.1, 64.5, 68.9]);
  });

  it('小さい円は太幅を半径の 35% に控える', () => {
    const [a, , c] = radii(0.25) as [number, number, number];
    expect(a - c).toBeCloseTo(17.5 * 0.35, 1);
  });

  it('細幅より細くはせず、線が太すぎるときは穴のない形になる', () => {
    const [, b, , d] = radii(0.25, { thicknessMm: 1 }) as [number, number, number, number];
    expect(b - d).toBeCloseTo(10);
    expect(radii(0.25, { widthMm: 5, thicknessMm: 4 })).toHaveLength(2);
  });

  it('ニブ角に合わせて楕円を傾け、内側は逆回りにする', () => {
    const { d } = buildStrokeShape({ geometry: circle(1), nib: { ...nib, angleDeg: 135 } }, 7);
    expect(d.match(/ 135 0 1 /g)).toHaveLength(2);
    expect(d.match(/ 135 0 0 /g)).toHaveLength(2);
  });

  it('描画範囲は外側の楕円に合う', () => {
    const bounds = strokeBounds([{ geometry: circle(1), nib }], 7)!;
    expect(bounds.width).toBeCloseTo(151);
    expect(bounds.height).toBeCloseTo(142.2);
  });
});

describe('M ニブの曲線', () => {
  it.each([
    [CURVES['二次ベジェ']!, 'M0 0Q70 140 140 0'],
    [CURVES['S字']!, 'M0 0C140 0 0 140 140 140'],
    [quarter, 'M0 0A70 70 0 0 1 70 70'],
    [CIRCLE, 'M140 70A70 70 0 0 1 0 70A70 70 0 0 1 140 70Z'],
  ])('SVG の曲線コマンドで出力する', (geometry, d) => {
    expect(buildStrokeShape({ geometry, nib: { type: 'M', widthMm: 0.55 } }, 7).d).toBe(d);
  });
});

describe('円弧', () => {
  it('サンプル点は端点を含み、中心から等距離にある', () => {
    const points = flattenGeometry(quarter);
    expect(distance(points[0]!, pt(0, 0))).toBeCloseTo(0);
    expect(distance(points.at(-1)!, pt(70, 70))).toBeCloseTo(0);
    for (const p of points) expect(distance(p, pt(0, 70))).toBeCloseTo(70);
  });

  it.each([pt(1, 1), pt(1, -1), pt(1, 3), pt(0, -2), pt(1.5, 0.5)])(
    '3 点円弧は通過点 %o を通る',
    (through) => {
      for (const [p0, p1] of [[pt(0, 0), pt(2, 0)], [pt(2, 0), pt(0, 0)]] as const) {
        const evaluate = curveEvaluator(arcThrough(p0, p1, through));
        const nearest = Math.min(
          ...Array.from({ length: 2001 }, (_, i) => distance(evaluate(i / 2000), through)),
        );
        expect(nearest).toBeLessThan(0.01);
        expect(distance(evaluate(1), p1)).toBeCloseTo(0);
      }
    },
  );

  it('一直線上の 3 点は直線になる', () => {
    expect(arcThrough(pt(0, 0), pt(2, 0), pt(1, 0)).kind).toBe('line');
  });

  it('四分円クイックモードは 90° の円弧を作り、反転できる', () => {
    const mode: DrawMode = { tool: 'arc', arcMode: 'quarter', arcFlipped: false };
    const points = [pt(0, 0), pt(1, 1)];
    expect(geometryFromPoints(mode, points)).toMatchObject({ kind: 'arc', sweep: true });
    const geometry = geometryFromPoints({ ...mode, arcFlipped: true }, points);
    expect(geometry).toMatchObject({ sweep: false });
    expect(geometry?.kind === 'arc' && geometry.radiusGrid).toBeCloseTo(1);
  });
});
