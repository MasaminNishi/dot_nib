import { useEditorStore, type EditorTool } from './store/useEditorStore';
import type { Point } from './types/document';

const TOOL_KEYS: Partial<Record<string, EditorTool>> = {
  v: 'select',
  l: 'line',
  o: 'circle',
  a: 'arc',
  q: 'quad',
  c: 'cubic',
};

const ARROWS: Partial<Record<string, Point>> = {
  arrowleft: { x: -1, y: 0 },
  arrowright: { x: 1, y: 0 },
  arrowup: { x: 0, y: -1 },
  arrowdown: { x: 0, y: 1 },
};

/** スライダーや選択欄を矢印キーなどで操作している最中か */
const isEditingField = (target: EventTarget | null): boolean =>
  target instanceof HTMLSelectElement ||
  (target instanceof HTMLInputElement && target.type !== 'checkbox');

/** 処理したキーなら true を返す */
function run(event: KeyboardEvent): boolean {
  const store = useEditorStore.getState();
  const key = event.key.toLowerCase();

  if (event.ctrlKey || event.metaKey) {
    if (key === 'z') (event.shiftKey ? store.redo : store.undo)();
    else if (key === '0') store.resetView();
    else if (key === 'd' && store.selectedIds.length > 0) store.duplicateSelected();
    else return false;
    return true;
  }
  if (event.altKey) return false;
  if (key === 'escape') {
    store.cancel();
    return true;
  }
  if (isEditingField(event.target)) return false;

  const tool = TOOL_KEYS[key];
  const arrow = ARROWS[key];
  if (tool) store.setTool(tool);
  else if (arrow && store.selectedIds.length > 0) store.moveSelected(arrow);
  else if (key === ' ' && store.pendingPoints.length > 0 && !event.repeat) store.flipArc();
  else if ((key === 'delete' || key === 'backspace') && store.selectedIds.length > 0)
    store.deleteSelected();
  else if (key === '1') store.setNibType('CM');
  else if (key === '2') store.setNibType('M');
  else return false;
  return true;
}

export function handleShortcut(event: KeyboardEvent): void {
  if (run(event)) event.preventDefault();
}
