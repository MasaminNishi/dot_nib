import { describe, expect, it } from 'vitest';
import type { CMNibConfig, GeometryData, InkMode, Point } from '../../types/document';
import { resolveJoints, type JointStroke } from '../joints';
import { buildStrokeShape, strokeBounds } from '../nibStroke';
import { UNIT_SCALE } from '../units';

const pt = (x: number, y: number): Point => ({ x, y });
const nib = (patch: Partial<CMNibConfig> = {}): CMNibConfig => ({
  type: 'CM', widthMm: 1.1, thicknessMm: 0.22, angleDeg: 45, widthMode: 'thick', ...patch,
});
const H = 5.5;
const RAD = Math.PI / 180;
const CENTER = pt(5, 5);

/** 中心の点から、指定した向きへ伸びる線 */
const ray = (deg: number, n = nib(), inkMode: InkMode = 'flat', length = 2): JointStroke => ({
  geometry: {
    kind: 'line',
    p0: CENTER,
    p1: pt(CENTER.x + length * Math.cos(deg * RAD), CENTER.y + length * Math.sin(deg * RAD)),
  },
  nib: n,
  inkMode,
});

const polygons = (strokes: JointStroke[]): Point[][] => {
  const joints = resolveJoints(strokes, 7);
  return strokes.map((stroke, i) =>
    buildStrokeShape(stroke, 7, { outline: true, ends: joints[i] })
      .d.slice(1, -1)
      .split('L')
      .map((pair) => {
        const [x, y] = pair.split(' ').map(Number);
        return pt(x! - CENTER.x * UNIT_SCALE, y! - CENTER.y * UNIT_SCALE);
      }),
  );
};

const contains = (polygon: Point[], p: Point): boolean =>
  polygon.reduce((winding, a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    const side = (b.x - a.x) * (p.y - a.y) - (p.x - a.x) * (b.y - a.y);
    if (a.y <= p.y && b.y > p.y && side > 0) return winding + 1;
    if (a.y > p.y && b.y <= p.y && side < 0) return winding - 1;
    return winding;
  }, 0) !== 0;

const around = (radius: number, step = 0.83): Point[] => {
  const points: Point[] = [];
  for (let x = -radius; x <= radius; x += step)
    for (let y = -radius; y <= radius; y += step) points.push(pt(x, y));
  return points;
};

/** 向き deg の帯に対する、点の位置（奥行きと、縁までの余裕） */
const inBand = (p: Point, deg: number, half = H) => {
  const [c, s] = [Math.cos(deg * RAD), Math.sin(deg * RAD)];
  return { along: p.x * c + p.y * s, margin: half - Math.abs(p.y * c - p.x * s) };
};

describe('2 本の線の角', () => {
  it.each([30, 45, 60, 90, 120, 135, 150, 175, 180])(
    '%d° で、縁を延ばして交わる形と一致する',
    (angle) => {
      for (const base of [0, 20, 45, 200]) {
        const directions = [base, base + angle];
        const shapes = polygons(directions.map((d) => ray(d)));
        const wrong = around(40).filter((p) => {
          const bands = directions.map((d) => inBand(p, d));
          const insides = bands.map((b) => Math.min(b.margin, b.along));
          // 線の本体か、両方の帯を延ばした重なり（先端の部分）なら塗られる
          const depth = Math.max(...insides, Math.min(...bands.map((b) => b.margin)));
          if (Math.abs(depth) < 0.1) return false;
          return shapes.some((s) => contains(s, p)) !== depth > 0;
        });
        expect(wrong).toEqual([]);
      }
    },
  );

  it('図形を回しても角の形は変わらない', () => {
    const tip = (base: number) =>
      Math.max(...polygons([ray(base), ray(base + 60)]).flat()
        .filter((p) => inBand(p, base + 30).along < 0)
        .map((p) => Math.hypot(p.x, p.y)));
    for (const base of [0, 15, 45, 90]) expect(tip(base)).toBeCloseTo(H / Math.sin(30 * RAD), 1);
  });

  it('鋭すぎる角は先を切り落とす', () => {
    for (const angle of [0, 1, 5, 15, 25]) {
      const reach = polygons([ray(10), ray(10 + angle)]).flat()
        .filter((p) => inBand(p, 10 + angle / 2).along < 0)
        .map((p) => Math.hypot(p.x, p.y));
      expect(Math.max(...reach)).toBeLessThan(H * 4.2);
      expect(Math.max(...reach)).toBeGreaterThan(H * 0.99);
    }
  });

  it('透過インクでは重ならず、隙間もない', () => {
    for (const angle of [40, 90, 130]) {
      const shapes = polygons([ray(0, nib(), 'translucent'), ray(angle, nib(), 'translucent')]);
      for (const p of around(30)) {
        const count = shapes.filter((s) => contains(s, p)).length;
        const bisector = inBand(p, angle / 2, 0).margin;
        if (Math.abs(bisector) > 0.1) expect(count).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('組み合わせ', () => {
  it('ニブ角が違う「変化する」の線は、それぞれの帯からはみ出さない', () => {
    const angled = (angleDeg: number) => nib({ widthMode: 'angled', angleDeg });
    const half = (angleDeg: number, deg: number) =>
      5.5 * Math.abs(Math.sin((angleDeg - deg) * RAD)) + 1.1 * Math.abs(Math.cos((angleDeg - deg) * RAD));
    const directions = [70, 110];
    const halves = [half(45, 70), half(135, 110)];
    const shapes = polygons([ray(70, angled(45)), ray(110, angled(135))]);
    const outside = around(30).filter((p) => {
      const bands = directions.map((d, i) => inBand(p, d, halves[i]));
      const depth = Math.max(
        ...bands.map((b) => Math.min(b.margin, b.along)),
        Math.min(...bands.map((b) => b.margin)),
      );
      return depth < -0.1 && shapes.some((s) => contains(s, p));
    });
    expect(outside).toEqual([]);
  });

  it('同じニブ角の「変化する」の線と、つながらない端には手を加えない', () => {
    const angled = nib({ widthMode: 'angled' });
    expect(resolveJoints([ray(0, angled), ray(50, angled)], 7)).toEqual([{}, {}]);
    expect(resolveJoints([ray(0)], 7)).toEqual([{}]);
    const joints = resolveJoints([ray(0), ray(50)], 7);
    expect(joints.map((j) => Object.keys(j))).toEqual([['start'], ['start']]);
  });

  it('3 本以上が集まっても、帯の外へはみ出さず中心に隙間もない', () => {
    for (const directions of [[0, 120, 240], [10, 55, 100], [0, 45, 90, 135, 180, 225, 270, 315]]) {
      const shapes = polygons(directions.map((d) => ray(d)));
      const wrong = around(30).filter((p) => {
        const bands = directions.map((d) => inBand(p, d));
        const body = Math.max(...bands.map((b) => Math.min(b.margin, b.along)));
        const filled = shapes.some((s) => contains(s, p));
        const spans = bands.filter((b) => b.margin > -0.1).length;
        return (body > 0.1 && !filled) || (body < -0.1 && filled && spans < 2);
      });
      expect(wrong).toEqual([]);
    }
  });

  it('線の途中に当たる線は、反対側へ飛び出さない', () => {
    const through: JointStroke = {
      geometry: { kind: 'line', p0: pt(3, 5), p1: pt(7, 5) }, nib: nib(), inkMode: 'flat',
    };
    for (const angle of [30, 45, 90, 140]) {
      const [, shape] = polygons([through, ray(angle)]);
      expect(Math.min(...shape!.map((p) => p.y))).toBeGreaterThanOrEqual(-H);
      // V 字の先が当たる場合も同じ
      const shapes = polygons([through, ray(angle), ray(angle + 25)]);
      expect(Math.min(...shapes.slice(1).flat().map((p) => p.y))).toBeGreaterThanOrEqual(-H);
    }
  });

  it('円周に当たる線は、円の反対側へ飛び出さない', () => {
    // 円周上の点が、円を描き始めた点と同じ場合と違う場合
    for (const rim of [CENTER, pt(5, 9)]) {
      const circle: JointStroke = {
        geometry: { kind: 'circle', center: pt(5, 7), rim },
        nib: nib(),
        inkMode: 'flat',
      };
      for (const angle of [-90, -45, -150]) {
        const strokes = [circle, ray(angle)];
        expect(resolveJoints(strokes, 7).map((j) => Object.keys(j))).toEqual([[], ['start']]);
        const [, shape] = polygons(strokes);
        const nearest = Math.min(...shape!.map((p) => Math.hypot(p.x, p.y - 140)));
        expect(nearest).toBeGreaterThanOrEqual(140 - H);
      }
    }
  });

  it('太さが変化する円につないだ線は、円の線の中に収まり、隙間もない', () => {
    const angled = nib({ widthMode: 'angled', angleDeg: 135 });
    for (const lineNib of [angled, nib()]) {
      for (const degrees of [0, 45, 90, 135, 200, 300]) {
        // 中心から外へ向かう線を、円周上の CENTER につなぐ
        const [c, s] = [Math.cos(degrees * RAD), Math.sin(degrees * RAD)];
        const strokes: JointStroke[] = [
          {
            geometry: { kind: 'circle', center: pt(CENTER.x - c, CENTER.y - s), rim: CENTER },
            nib: angled,
            inkMode: 'flat',
          },
          ray(degrees, lineNib),
        ];
        const end = resolveJoints(strokes, 7)[1]!.start!;
        // 円の内側の縁は、中心線から最大でも太幅の半分
        for (const p of [...end.ccw, ...end.cw]) {
          const fromCenter = Math.hypot(
            p.x - (CENTER.x - c) * UNIT_SCALE, p.y - (CENTER.y - s) * UNIT_SCALE,
          );
          expect(fromCenter).toBeGreaterThan(70 - H);
          expect(fromCenter).toBeLessThan(70 + H);
        }
        expect(end.apex).not.toBeNull();
      }
    }
  });

  it('太さが違っても、角の先で縁が揃う', () => {
    const shapes = polygons([ray(0), ray(90, nib({ widthMode: 'thin' }))]);
    const all = shapes.flat();
    expect(Math.min(...all.map((p) => p.x))).toBeCloseTo(-1.1);
    expect(Math.min(...all.map((p) => p.y))).toBeCloseTo(-H);
  });

  it('滑らかにつながる半円どうしは円環になる', () => {
    const arc = (p0: Point, p1: Point): JointStroke => ({
      geometry: { kind: 'arc', p0, p1, radiusGrid: 1, largeArc: false, sweep: true },
      nib: nib(),
      inkMode: 'flat',
    });
    const strokes = [arc(pt(4, 5), pt(6, 5)), arc(pt(6, 5), pt(4, 5))];
    const shapes = polygons(strokes);
    const wrong = around(80, 1.7).filter((p) => {
      const depth = H - Math.abs(Math.hypot(p.x, p.y) - 70);
      return Math.abs(depth) > 0.4 && shapes.some((s) => contains(s, p)) !== depth > 0;
    });
    expect(wrong).toEqual([]);
  });

  it('曲線と直線の角でも、つなぎ目に隙間やはみ出しがない', () => {
    const quad: GeometryData = { kind: 'quad', p0: CENTER, p1: pt(7, 7), cp: pt(7, 5) };
    const strokes: JointStroke[] = [{ geometry: quad, nib: nib(), inkMode: 'flat' }, ray(60)];
    const shapes = polygons(strokes);
    for (const p of around(12, 0.7)) {
      const [a, b] = [inBand(p, 0), inBand(p, 60)];
      const depth = Math.max(
        Math.min(a.margin, a.along), Math.min(b.margin, b.along), Math.min(a.margin, b.margin),
      );
      if (Math.abs(depth) > 0.8) expect(shapes.some((s) => contains(s, p))).toBe(depth > 0);
    }
  });

  it('描画範囲に角の先端を含める', () => {
    const strokes = [ray(45), ray(135)];
    const bounds = strokeBounds(strokes, 7, resolveJoints(strokes, 7))!;
    expect(bounds.y).toBeCloseTo(350 - H * Math.SQRT2, 1);
  });
});
