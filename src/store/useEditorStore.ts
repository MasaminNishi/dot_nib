import { create } from 'zustand';
import {
  acceptsPoint,
  geometryFromPoints,
  requiredPoints,
  type ArcMode,
  type DrawMode,
  type DrawTool,
} from '../engine/drawing';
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
  mode: DrawMode;
  /** 直線の連続描画（ポリライン）モード */
  continuous: boolean;
  /** 描画中ストロークの確定済みの点。始点, 終点, 制御点… の順 */
  pendingPoints: Point[];

  setNibType: (type: NibType) => void;
  updateMNib: (patch: Partial<Omit<MNibConfig, 'type'>>) => void;
  updateCMNib: (patch: Partial<Omit<CMNibConfig, 'type'>>) => void;
  setColor: (color: string) => void;
  setTool: (tool: DrawTool) => void;
  setArcMode: (arcMode: ArcMode) => void;
  flipArc: () => void;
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
  mode: { tool: 'line', arcMode: 'quarter', arcFlipped: false },
  continuous: false,
  pendingPoints: [],

  setNibType: (nibType) => set({ nibType }),
  updateMNib: (patch) => set((s) => ({ mNib: { ...s.mNib, ...patch } })),
  updateCMNib: (patch) => set((s) => ({ cmNib: { ...s.cmNib, ...patch } })),
  setColor: (color) => set({ color }),
  setTool: (tool) => set((s) => ({ mode: { ...s.mode, tool }, pendingPoints: [] })),
  setArcMode: (arcMode) => set((s) => ({ mode: { ...s.mode, arcMode }, pendingPoints: [] })),
  flipArc: () => set((s) => ({ mode: { ...s.mode, arcFlipped: !s.mode.arcFlipped } })),
  setContinuous: (continuous) => set({ continuous, pendingPoints: [] }),
  updateGrid: (patch) =>
    set((s) => ({ doc: { ...s.doc, grid: { ...s.doc.grid, ...patch } } })),
  setBackground: (patch) =>
    set((s) => ({ doc: { ...s.doc, background: { ...s.doc.background, ...patch } } })),

  clickPoint: (point) =>
    set((s) => {
      const continuous = s.continuous && s.mode.tool === 'line';
      const last = s.pendingPoints.at(-1);
      // 連続描画中に同じ点をもう一度クリックしたら終了。単発の直線なら点打ちになる。
      if (continuous && last && samePoint(last, point)) return { pendingPoints: [] };
      if (!acceptsPoint(s.mode, s.pendingPoints, point)) return s;
      const points = [...s.pendingPoints, point];
      const geometry =
        points.length === requiredPoints(s.mode) ? geometryFromPoints(s.mode, points) : null;
      if (!geometry) return { pendingPoints: points };
      const stroke: StrokeObject = {
        id: crypto.randomUUID(),
        geometry,
        nib: selectNib(s),
        color: s.color,
      };
      return {
        doc: { ...s.doc, strokes: [...s.doc.strokes, stroke] },
        past: [...s.past, s.doc.strokes],
        future: [],
        pendingPoints: continuous ? [point] : [],
      };
    }),
  cancelDrawing: () => set({ pendingPoints: [] }),
  undo: () =>
    set((s) => {
      const previous = s.past.at(-1);
      if (!previous) return s;
      return {
        doc: { ...s.doc, strokes: previous },
        past: s.past.slice(0, -1),
        future: [s.doc.strokes, ...s.future],
        pendingPoints: [],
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
        pendingPoints: [],
      };
    }),
}));

/** 現在選択中のニブ設定 */
export const selectNib = (s: Pick<EditorState, 'nibType' | 'mNib' | 'cmNib'>): NibConfig =>
  s.nibType === 'M' ? s.mNib : s.cmNib;
