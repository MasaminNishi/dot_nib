import { create } from 'zustand';
import type {
  BackgroundConfig,
  CMNibConfig,
  DocumentState,
  GridConfig,
  MNibConfig,
  NibConfig,
  NibType,
  Point,
  StrokeObject,
} from '../types/document';

interface EditorState {
  doc: DocumentState;
  past: StrokeObject[][];
  future: StrokeObject[][];

  nibType: NibType;
  mNib: MNibConfig;
  cmNib: CMNibConfig;
  color: string;
  /** 連続描画（ポリライン）モード */
  continuous: boolean;
  /** 直線の確定済み始点 */
  pendingStart: Point | null;

  setNibType: (type: NibType) => void;
  updateMNib: (patch: Partial<Omit<MNibConfig, 'type'>>) => void;
  updateCMNib: (patch: Partial<Omit<CMNibConfig, 'type'>>) => void;
  setColor: (color: string) => void;
  setContinuous: (continuous: boolean) => void;
  updateGrid: (patch: Partial<GridConfig>) => void;
  setBackground: (patch: Partial<BackgroundConfig>) => void;

  /** スナップ済みの点をクリックしたときの処理 */
  clickPoint: (point: Point) => void;
  cancelDrawing: () => void;
  undo: () => void;
  redo: () => void;
}

const samePoint = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;

export const useEditorStore = create<EditorState>()((set) => ({
  doc: {
    version: '1',
    grid: {
      cols: 16,
      rows: 16,
      unitMm: 7,
      subdivisions: 1,
      showRuledLines: true,
      showDots: true,
    },
    background: { type: 'paper', color: '#ffffff' },
    strokes: [],
  },
  past: [],
  future: [],

  nibType: 'CM',
  mNib: { type: 'M', widthMm: 0.55 },
  cmNib: { type: 'CM', widthMm: 1.1, thicknessMm: 0.22, angleDeg: 45 },
  color: '#1f2a44',
  continuous: false,
  pendingStart: null,

  setNibType: (nibType) => set({ nibType }),
  updateMNib: (patch) => set((s) => ({ mNib: { ...s.mNib, ...patch } })),
  updateCMNib: (patch) => set((s) => ({ cmNib: { ...s.cmNib, ...patch } })),
  setColor: (color) => set({ color }),
  setContinuous: (continuous) => set({ continuous }),
  updateGrid: (patch) =>
    set((s) => ({ doc: { ...s.doc, grid: { ...s.doc.grid, ...patch } } })),
  setBackground: (patch) =>
    set((s) => ({ doc: { ...s.doc, background: { ...s.doc.background, ...patch } } })),

  clickPoint: (point) =>
    set((s) => {
      if (!s.pendingStart) return { pendingStart: point };
      // 連続描画中に同じ点をもう一度クリックしたら終了。単発なら点打ちになる。
      if (s.continuous && samePoint(s.pendingStart, point)) return { pendingStart: null };
      const stroke: StrokeObject = {
        id: crypto.randomUUID(),
        geometry: { kind: 'line', p0: s.pendingStart, p1: point },
        nib: selectNib(s),
        color: s.color,
      };
      return {
        doc: { ...s.doc, strokes: [...s.doc.strokes, stroke] },
        past: [...s.past, s.doc.strokes],
        future: [],
        pendingStart: s.continuous ? point : null,
      };
    }),
  cancelDrawing: () => set({ pendingStart: null }),
  undo: () =>
    set((s) => {
      const previous = s.past.at(-1);
      if (!previous) return s;
      return {
        doc: { ...s.doc, strokes: previous },
        past: s.past.slice(0, -1),
        future: [s.doc.strokes, ...s.future],
        pendingStart: null,
      };
    }),
  redo: () =>
    set((s) => {
      const [next, ...future] = s.future;
      if (!next) return s;
      return {
        doc: { ...s.doc, strokes: next },
        past: [...s.past, s.doc.strokes],
        future,
        pendingStart: null,
      };
    }),
}));

/** 現在選択中のニブ設定 */
export const selectNib = (s: Pick<EditorState, 'nibType' | 'mNib' | 'cmNib'>): NibConfig =>
  s.nibType === 'M' ? s.mNib : s.cmNib;
