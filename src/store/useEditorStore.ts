import { create } from 'zustand';
import { createDocument } from '../engine/documentIO';
import {
  acceptsPoint,
  geometryFromPoints,
  requiredPoints,
  type ArcMode,
  type DrawMode,
  type DrawTool,
} from '../engine/drawing';
import { transformStrokes } from '../engine/editing';
import {
  applySymmetry,
  gridCenter,
  translateGeometry,
  type Matrix,
  type SymmetrySettings,
} from '../engine/transform';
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

export type EditorTool = 'select' | DrawTool;

interface EditorState {
  doc: DocumentState;
  past: StrokeObject[][];
  future: StrokeObject[][];
  /** 直前の編集。スライダー操作などの連続した変更を 1 回の Undo にまとめるために使う */
  lastEdit: { key: string; time: number } | null;

  nibType: NibType;
  mNib: MNibConfig;
  cmNib: CMNibConfig;
  color: string;

  selecting: boolean;
  selectedIds: string[];
  mode: DrawMode;
  /** 直線の連続描画（ポリライン）モード */
  continuous: boolean;
  /** 描画中ストロークの確定済みの点。始点, 終点, 制御点… の順 */
  pendingPoints: Point[];
  symmetry: SymmetrySettings;
  /** 次のクリックを対称の中心として扱う */
  pickingCenter: boolean;

  /** ニブと色の変更は、選択中のストロークがあればそれに、なければこれから描く線に適用する */
  setNibType: (type: NibType) => void;
  updateMNib: (patch: Partial<Omit<MNibConfig, 'type'>>) => void;
  updateCMNib: (patch: Partial<Omit<CMNibConfig, 'type'>>) => void;
  setColor: (color: string) => void;

  setTool: (tool: EditorTool) => void;
  setArcMode: (arcMode: ArcMode) => void;
  flipArc: () => void;
  setContinuous: (continuous: boolean) => void;
  updateSymmetry: (patch: Partial<SymmetrySettings>) => void;
  setPickingCenter: (picking: boolean) => void;
  updateGrid: (patch: Partial<GridConfig>) => void;
  setBackground: (patch: Partial<BackgroundConfig>) => void;

  /** スナップ済みの点をクリックしたときの処理 */
  clickPoint: (point: Point) => void;
  /** 描画の中断、選択解除 */
  cancel: () => void;

  select: (ids: string[]) => void;
  replaceStrokes: (strokes: readonly StrokeObject[]) => void;
  deleteSelected: () => void;
  duplicateSelected: () => void;
  transformSelected: (matrix: Matrix) => void;
  moveSelected: (delta: Point) => void;

  clearStrokes: () => void;
  loadDocument: (doc: DocumentState) => void;
  undo: () => void;
  redo: () => void;
}

const samePoint = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;

const COALESCE_MS = 1000;

/** ストロークの変更を履歴に積む。coalesceKey が直前と同じなら 1 つの変更にまとめる。 */
function commit(s: EditorState, strokes: StrokeObject[], coalesceKey?: string) {
  const time = Date.now();
  const merge =
    coalesceKey !== undefined &&
    s.lastEdit?.key === coalesceKey &&
    time - s.lastEdit.time < COALESCE_MS;
  return {
    doc: { ...s.doc, strokes },
    past: merge ? s.past : [...s.past, s.doc.strokes],
    future: [],
    lastEdit: coalesceKey === undefined ? null : { key: coalesceKey, time },
  };
}

function editSelected(
  s: EditorState,
  edit: (stroke: StrokeObject) => StrokeObject,
  coalesceName?: string,
) {
  return commit(
    s,
    s.doc.strokes.map((stroke) => (s.selectedIds.includes(stroke.id) ? edit(stroke) : stroke)),
    coalesceName && `${coalesceName}:${s.selectedIds.join()}`,
  );
}

function restore(s: EditorState, strokes: StrokeObject[]) {
  return {
    doc: { ...s.doc, strokes },
    selectedIds: s.selectedIds.filter((id) => strokes.some((stroke) => stroke.id === id)),
    pendingPoints: [],
    lastEdit: null,
  };
}

const byId = (strokes: readonly StrokeObject[]) => new Map(strokes.map((s) => [s.id, s]));

export const useEditorStore = create<EditorState>()((set) => ({
  doc: createDocument(),
  past: [],
  future: [],
  lastEdit: null,

  nibType: 'CM',
  mNib: { type: 'M', widthMm: 0.55 },
  cmNib: { type: 'CM', widthMm: 1.1, thicknessMm: 0.22, angleDeg: 45 },
  color: '#1f2a44',

  selecting: false,
  selectedIds: [],
  mode: { tool: 'line', arcMode: 'quarter', arcFlipped: false },
  continuous: false,
  pendingPoints: [],
  symmetry: { mode: 'none', center: null, transformNibAngle: true },
  pickingCenter: false,

  setNibType: (type) =>
    set((s) => {
      if (s.selectedIds.length === 0) return { nibType: type };
      const nib = type === 'M' ? s.mNib : s.cmNib;
      return editSelected(s, (stroke) => (stroke.nib.type === type ? stroke : { ...stroke, nib }));
    }),
  updateMNib: (patch) =>
    set((s) => {
      if (s.selectedIds.length === 0) return { mNib: { ...s.mNib, ...patch } };
      return editSelected(
        s,
        (stroke) =>
          stroke.nib.type === 'M' ? { ...stroke, nib: { ...stroke.nib, ...patch } } : stroke,
        `M:${Object.keys(patch).join()}`,
      );
    }),
  updateCMNib: (patch) =>
    set((s) => {
      if (s.selectedIds.length === 0) return { cmNib: { ...s.cmNib, ...patch } };
      return editSelected(
        s,
        (stroke) =>
          stroke.nib.type === 'CM' ? { ...stroke, nib: { ...stroke.nib, ...patch } } : stroke,
        `CM:${Object.keys(patch).join()}`,
      );
    }),
  setColor: (color) =>
    set((s) =>
      s.selectedIds.length === 0
        ? { color }
        : editSelected(s, (stroke) => ({ ...stroke, color }), 'color'),
    ),

  setTool: (tool) =>
    set((s) => ({
      selecting: tool === 'select',
      mode: tool === 'select' ? s.mode : { ...s.mode, tool },
      selectedIds: tool === 'select' ? s.selectedIds : [],
      pendingPoints: [],
    })),
  setArcMode: (arcMode) => set((s) => ({ mode: { ...s.mode, arcMode }, pendingPoints: [] })),
  flipArc: () => set((s) => ({ mode: { ...s.mode, arcFlipped: !s.mode.arcFlipped } })),
  setContinuous: (continuous) => set({ continuous, pendingPoints: [] }),
  updateSymmetry: (patch) =>
    set((s) => ({ symmetry: { ...s.symmetry, ...patch }, pickingCenter: false })),
  setPickingCenter: (pickingCenter) => set({ pickingCenter, pendingPoints: [] }),
  updateGrid: (patch) =>
    set((s) => ({ doc: { ...s.doc, grid: { ...s.doc.grid, ...patch } } })),
  setBackground: (patch) =>
    set((s) => ({ doc: { ...s.doc, background: { ...s.doc.background, ...patch } } })),

  clickPoint: (point) =>
    set((s) => {
      if (s.pickingCenter)
        return { symmetry: { ...s.symmetry, center: point }, pickingCenter: false };
      const continuous = s.continuous && s.mode.tool === 'line';
      const last = s.pendingPoints.at(-1);
      // 連続描画中に同じ点をもう一度クリックしたら終了。単発の直線なら点打ちになる。
      if (continuous && last && samePoint(last, point)) return { pendingPoints: [] };
      if (!acceptsPoint(s.mode, s.pendingPoints, point)) return s;
      const points = [...s.pendingPoints, point];
      const geometry =
        points.length === requiredPoints(s.mode) ? geometryFromPoints(s.mode, points) : null;
      if (!geometry) return { pendingPoints: points };

      const copies = applySymmetry(
        { geometry, nib: selectNib(s) },
        s.symmetry,
        selectSymmetryCenter(s),
      );
      const group = copies.length > 1 ? { groupId: crypto.randomUUID() } : {};
      const added = copies.map((copy): StrokeObject => ({
        id: crypto.randomUUID(),
        ...copy,
        color: s.color,
        ...group,
      }));
      return {
        ...commit(s, [...s.doc.strokes, ...added]),
        pendingPoints: continuous ? [point] : [],
      };
    }),
  cancel: () =>
    set((s) =>
      s.pickingCenter ? { pickingCenter: false } : { pendingPoints: [], selectedIds: [] },
    ),

  select: (selectedIds) => set({ selectedIds, lastEdit: null }),
  replaceStrokes: (strokes) =>
    set((s) => {
      const replacements = byId(strokes);
      return commit(s, s.doc.strokes.map((stroke) => replacements.get(stroke.id) ?? stroke));
    }),
  deleteSelected: () =>
    set((s) => {
      if (s.selectedIds.length === 0) return s;
      const rest = s.doc.strokes.filter((stroke) => !s.selectedIds.includes(stroke.id));
      return { ...commit(s, rest), selectedIds: [] };
    }),
  duplicateSelected: () =>
    set((s) => {
      const groups = new Map<string, string>();
      const newGroup = (id: string) => {
        const next = groups.get(id) ?? crypto.randomUUID();
        groups.set(id, next);
        return next;
      };
      const copies = selectSelected(s).map((stroke): StrokeObject => ({
        ...stroke,
        id: crypto.randomUUID(),
        geometry: translateGeometry(stroke.geometry, { x: 1, y: 1 }),
        ...(stroke.groupId === undefined ? {} : { groupId: newGroup(stroke.groupId) }),
      }));
      if (copies.length === 0) return s;
      return {
        ...commit(s, [...s.doc.strokes, ...copies]),
        selectedIds: copies.map((copy) => copy.id),
      };
    }),
  transformSelected: (matrix) =>
    set((s) => {
      if (s.selectedIds.length === 0) return s;
      const moved = byId(
        transformStrokes(selectSelected(s), matrix, s.symmetry.transformNibAngle),
      );
      return editSelected(s, (stroke) => moved.get(stroke.id) ?? stroke);
    }),
  moveSelected: (delta) =>
    set((s) => {
      if (s.selectedIds.length === 0) return s;
      return editSelected(
        s,
        (stroke) => ({ ...stroke, geometry: translateGeometry(stroke.geometry, delta) }),
        'move',
      );
    }),

  clearStrokes: () =>
    set((s) =>
      s.doc.strokes.length === 0
        ? s
        : { ...commit(s, []), selectedIds: [], pendingPoints: [] },
    ),
  loadDocument: (doc) =>
    set((s) => ({
      doc,
      past: [],
      future: [],
      lastEdit: null,
      selectedIds: [],
      pendingPoints: [],
      pickingCenter: false,
      symmetry: { ...s.symmetry, center: null },
    })),
  undo: () =>
    set((s) => {
      const previous = s.past.at(-1);
      if (!previous) return s;
      return {
        ...restore(s, previous),
        past: s.past.slice(0, -1),
        future: [s.doc.strokes, ...s.future],
      };
    }),
  redo: () =>
    set((s) => {
      const [next, ...future] = s.future;
      if (!next) return s;
      return { ...restore(s, next), past: [...s.past, s.doc.strokes], future };
    }),
}));

/** これから描く線のニブ設定 */
export const selectNib = (s: Pick<EditorState, 'nibType' | 'mNib' | 'cmNib'>): NibConfig =>
  s.nibType === 'M' ? s.mNib : s.cmNib;

export const selectSelected = (s: Pick<EditorState, 'doc' | 'selectedIds'>): StrokeObject[] =>
  s.doc.strokes.filter((stroke) => s.selectedIds.includes(stroke.id));

export const selectSymmetryCenter = (s: Pick<EditorState, 'doc' | 'symmetry'>): Point =>
  s.symmetry.center ?? gridCenter(s.doc.grid);
