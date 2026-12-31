import { useRef, useState, type PointerEvent } from 'react';
import {
  geometryHandles,
  moveHandle,
  strokeAt,
  strokesInRect,
  type HandleKey,
} from '../../engine/editing';
import { distance } from '../../engine/geometry';
import { translateGeometry } from '../../engine/transform';
import { selectSelected, useEditorStore } from '../../store/useEditorStore';
import type { Point, StrokeObject } from '../../types/document';

type Drag =
  | { kind: 'move'; strokes: StrokeObject[]; from: Point; delta: Point }
  | { kind: 'handle'; stroke: StrokeObject; key: HandleKey; from: Point; to: Point | null }
  | { kind: 'marquee'; from: Point; to: Point; keep: string[] };

/** ハンドルをつかめる距離（グリッド単位） */
const GRAB_RADIUS = 0.25;
/** ドラッグとみなす移動距離（グリッド単位） */
const DRAG_THRESHOLD = 0.1;

/** ドラッグ中の内容を反映したストローク。変更がなければ空 */
function draggedStrokes(drag: Drag | null): StrokeObject[] {
  if (drag?.kind === 'handle' && drag.to) {
    const geometry = moveHandle(drag.stroke.geometry, drag.key, drag.to);
    return geometry === drag.stroke.geometry ? [] : [{ ...drag.stroke, geometry }];
  }
  if (drag?.kind === 'move' && (drag.delta.x !== 0 || drag.delta.y !== 0)) {
    const { strokes, delta } = drag;
    return strokes.map((s) => ({ ...s, geometry: translateGeometry(s.geometry, delta) }));
  }
  return [];
}

/**
 * 選択ツールのポインタ操作。ドラッグ中の変更はここで保持し、離した時点で 1 回だけ確定する。
 * point はグリッド座標、snapped はそれを最寄りのドットに寄せたもの。
 */
export function useSelectionDrag() {
  const [current, setCurrent] = useState<Drag | null>(null);
  // pointerup は直前の pointermove の再描画より先に届くことがあるため、最新値は ref から読む
  const latest = useRef<Drag | null>(null);
  const setDrag = (next: Drag | null) => {
    latest.current = next;
    setCurrent(next);
  };

  const start = (event: PointerEvent, point: Point) => {
    const store = useEditorStore.getState();
    const { strokes, grid } = store.doc;
    const selected = selectSelected(store);

    const [single] = selected;
    if (single && selected.length === 1) {
      const handle = geometryHandles(single.geometry)
        .filter((h) => distance(h.point, point) <= GRAB_RADIUS)
        .sort((a, b) => distance(a.point, point) - distance(b.point, point))[0];
      if (handle) {
        setDrag({ kind: 'handle', stroke: single, key: handle.key, from: point, to: null });
        return;
      }
    }

    const hit = strokeAt(strokes, point, grid.unitMm);
    if (!hit) {
      const keep = event.shiftKey ? store.selectedIds : [];
      store.select(keep);
      setDrag({ kind: 'marquee', from: point, to: point, keep });
      return;
    }
    const isSelected = store.selectedIds.includes(hit.id);
    if (event.shiftKey) {
      store.select(
        isSelected
          ? store.selectedIds.filter((id) => id !== hit.id)
          : [...store.selectedIds, hit.id],
      );
      return;
    }
    if (!isSelected) store.select([hit.id]);
    setDrag({
      kind: 'move',
      strokes: isSelected ? selected : [hit],
      from: point,
      delta: { x: 0, y: 0 },
    });
  };

  const move = (point: Point, snapped: Point) => {
    const drag = latest.current;
    if (drag?.kind === 'marquee') setDrag({ ...drag, to: point });
    else if (drag?.kind === 'handle') {
      // クリックしただけで、グリッド外にある円弧の通過点が動かないようにする
      if (drag.to || distance(drag.from, point) > DRAG_THRESHOLD) setDrag({ ...drag, to: snapped });
    } else if (drag?.kind === 'move') {
      // 端点ではなく移動量を丸める。どこをつかんでも同じ感覚で動く
      const { subdivisions } = useEditorStore.getState().doc.grid;
      const step = (from: number, to: number) =>
        Math.round((to - from) * subdivisions) / subdivisions;
      setDrag({
        ...drag,
        delta: { x: step(drag.from.x, point.x), y: step(drag.from.y, point.y) },
      });
    }
  };

  const end = () => {
    const drag = latest.current;
    if (!drag) return;
    const store = useEditorStore.getState();
    if (drag.kind === 'marquee') {
      const ids = strokesInRect(store.doc.strokes, drag.from, drag.to).map((s) => s.id);
      store.select([...new Set([...drag.keep, ...ids])]);
    } else {
      const changed = draggedStrokes(drag);
      if (changed.length > 0) store.replaceStrokes(changed);
    }
    setDrag(null);
  };

  /** 対称描画で同時に作られたストロークをまとめて選択する */
  const selectGroup = (point: Point) => {
    const store = useEditorStore.getState();
    const groupId = strokeAt(store.doc.strokes, point, store.doc.grid.unitMm)?.groupId;
    if (groupId === undefined) return;
    store.select(store.doc.strokes.filter((s) => s.groupId === groupId).map((s) => s.id));
  };

  return {
    start,
    move,
    end,
    abort: () => setDrag(null),
    selectGroup,
    preview: draggedStrokes(current),
    marquee: current?.kind === 'marquee' ? current : null,
  };
}
