import { useEditorStore } from '../store/useEditorStore';

const button =
  'rounded px-3 py-1.5 text-xs text-stone-700 hover:bg-stone-100 disabled:pointer-events-none disabled:opacity-35';

export function Header({ onExport }: { onExport: () => void }) {
  const canUndo = useEditorStore((s) => s.past.length > 0);
  const canRedo = useEditorStore((s) => s.future.length > 0);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);

  return (
    <header className="flex items-center gap-1 border-b border-stone-200 bg-white px-4 py-2">
      <h1 className="mr-4 text-sm font-semibold text-slate-800">DotNib</h1>
      <button type="button" onClick={undo} disabled={!canUndo} className={button}>
        元に戻す
      </button>
      <button type="button" onClick={redo} disabled={!canRedo} className={button}>
        やり直す
      </button>
      <button
        type="button"
        onClick={onExport}
        className="ml-auto rounded bg-slate-800 px-3 py-1.5 text-xs text-white hover:bg-slate-700"
      >
        SVGを書き出す
      </button>
    </header>
  );
}
