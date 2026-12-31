import type {
  BackgroundConfig,
  DocumentState,
  GeometryData,
  GridConfig,
  InkMode,
  NibConfig,
  Point,
  StrokeObject,
  Subdivisions,
  WidthMode,
} from '../types/document';

export const DOCUMENT_VERSION = '1';

export function createDocument(): DocumentState {
  return {
    version: DOCUMENT_VERSION,
    grid: {
      cols: 16,
      rows: 16,
      unitMm: 7,
      subdivisions: 1,
      showRuledLines: true,
      showDots: true,
      showCircleGuide: false,
      showMarginGuide: false,
    },
    background: { type: 'paper', color: '#ffffff' },
    strokes: [],
  };
}

export const serializeDocument = (doc: DocumentState): string => `${JSON.stringify(doc, null, 2)}\n`;

/** 読み込めないデータ。message は「どこが不正か」を示す。 */
export class DocumentParseError extends Error {}

type Fields = Record<string, unknown>;

function fail(path: string): never {
  throw new DocumentParseError(`${path} の値が正しくありません`);
}

function object(value: unknown, path: string): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(path);
  return value as Fields;
}

function number(value: unknown, path: string, min: number, max: number): number {
  if (typeof value !== 'number' || !(value >= min && value <= max)) fail(path);
  return value;
}

function integer(value: unknown, path: string, min: number, max: number): number {
  const n = number(value, path, min, max);
  return Number.isInteger(n) ? n : fail(path);
}

function boolean(value: unknown, path: string): boolean {
  return typeof value === 'boolean' ? value : fail(path);
}

/** 後から追加した項目。古いファイルには存在しないので false とみなす */
const optionalBoolean = (value: unknown, path: string): boolean =>
  value === undefined ? false : boolean(value, path);

function string(value: unknown, path: string): string {
  return typeof value === 'string' && value !== '' ? value : fail(path);
}

function color(value: unknown, path: string): string {
  const text = string(value, path);
  return /^#[0-9a-f]{6}$/i.test(text) ? text : fail(path);
}

function point(value: unknown, path: string): Point {
  const { x, y } = object(value, path);
  return { x: number(x, `${path}.x`, -1000, 1000), y: number(y, `${path}.y`, -1000, 1000) };
}

function geometry(value: unknown, path: string): GeometryData {
  const o = object(value, path);
  const at = (key: string) => point(o[key], `${path}.${key}`);
  if (o.kind === 'circle') return { kind: 'circle', center: at('center'), rim: at('rim') };
  const ends = { p0: at('p0'), p1: at('p1') };
  switch (o.kind) {
    case 'line':
      return { kind: 'line', ...ends };
    case 'quad':
      return { kind: 'quad', ...ends, cp: at('cp') };
    case 'cubic':
      return { kind: 'cubic', ...ends, cp1: at('cp1'), cp2: at('cp2') };
    case 'arc':
      return {
        kind: 'arc',
        ...ends,
        radiusGrid: number(o.radiusGrid, `${path}.radiusGrid`, 0, 1e6),
        largeArc: boolean(o.largeArc, `${path}.largeArc`),
        sweep: boolean(o.sweep, `${path}.sweep`),
      };
    default:
      return fail(`${path}.kind`);
  }
}

function widthMode(value: unknown, path: string): WidthMode {
  if (value === undefined) return 'angled'; // この項目がない古いファイル
  return value === 'angled' || value === 'thick' || value === 'thin' ? value : fail(path);
}

function nib(value: unknown, path: string): NibConfig {
  const o = object(value, path);
  const widthMm = number(o.widthMm, `${path}.widthMm`, 0.01, 100);
  switch (o.type) {
    case 'M':
      return { type: 'M', widthMm };
    case 'CM':
      return {
        type: 'CM',
        widthMm,
        thicknessMm: number(o.thicknessMm, `${path}.thicknessMm`, 0.01, 100),
        angleDeg: number(o.angleDeg, `${path}.angleDeg`, 0, 180),
        widthMode: widthMode(o.widthMode, `${path}.widthMode`),
      };
    default:
      return fail(`${path}.type`);
  }
}

function inkMode(value: unknown, path: string): InkMode {
  if (value === undefined) return 'flat'; // この項目がない古いファイル
  return value === 'flat' || value === 'translucent' ? value : fail(path);
}

function stroke(value: unknown, path: string): StrokeObject {
  const o = object(value, path);
  return {
    id: string(o.id, `${path}.id`),
    geometry: geometry(o.geometry, `${path}.geometry`),
    nib: nib(o.nib, `${path}.nib`),
    color: color(o.color, `${path}.color`),
    inkMode: inkMode(o.inkMode, `${path}.inkMode`),
    ...(o.groupId === undefined ? {} : { groupId: string(o.groupId, `${path}.groupId`) }),
  };
}

function subdivisions(value: unknown, path: string): Subdivisions {
  return value === 1 || value === 2 || value === 4 ? value : fail(path);
}

function grid(value: unknown): GridConfig {
  const o = object(value, 'grid');
  return {
    cols: integer(o.cols, 'grid.cols', 1, 64),
    rows: integer(o.rows, 'grid.rows', 1, 64),
    unitMm: number(o.unitMm, 'grid.unitMm', 0.1, 100),
    subdivisions: subdivisions(o.subdivisions, 'grid.subdivisions'),
    showRuledLines: boolean(o.showRuledLines, 'grid.showRuledLines'),
    showDots: boolean(o.showDots, 'grid.showDots'),
    showCircleGuide: optionalBoolean(o.showCircleGuide, 'grid.showCircleGuide'),
    showMarginGuide: optionalBoolean(o.showMarginGuide, 'grid.showMarginGuide'),
  };
}

function background(value: unknown): BackgroundConfig {
  const o = object(value, 'background');
  const { type } = o;
  if (type !== 'transparent' && type !== 'paper' && type !== 'solid') fail('background.type');
  return { type, color: color(o.color, 'background.color') };
}

/** JSON 文字列を検証しながら読み込む。不正な内容なら DocumentParseError を投げる。 */
export function parseDocument(text: string): DocumentState {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new DocumentParseError('JSON として読み込めません');
  }
  const o = object(json, 'ファイル');
  if (o.version !== DOCUMENT_VERSION) throw new DocumentParseError('対応していないバージョンです');
  if (!Array.isArray(o.strokes)) fail('strokes');
  const strokes = o.strokes.map((s: unknown, i) => stroke(s, `strokes[${i}]`));
  if (new Set(strokes.map((s) => s.id)).size !== strokes.length)
    throw new DocumentParseError('ストロークの id が重複しています');
  return {
    version: DOCUMENT_VERSION,
    grid: grid(o.grid),
    background: background(o.background),
    strokes,
  };
}
