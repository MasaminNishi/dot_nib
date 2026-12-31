import { useRef } from 'react';
import { DocumentParseError, parseDocument, serializeDocument } from '../engine/documentIO';
import { useEditorStore } from '../store/useEditorStore';
import { downloadText } from './download';

const button =
  'rounded px-3 py-1.5 text-xs text-stone-700 hover:bg-stone-100 disabled:pointer-events-none disabled:opacity-35';

async function openFile(file: File) {
  const store = useEditorStore.getState();
  try {
    const doc = parseDocument(await file.text());
    const replace =
      store.doc.strokes.length === 0 ||
      window.confirm('今の絵を閉じて、ファイルの内容に置き換えますか？');
    if (replace) store.loadDocument(doc);
  } catch (error) {
    if (!(error instanceof DocumentParseError)) throw error;
    window.alert(`${file.name} を開けませんでした。\n${error.message}`);
  }
}

function ZoomControls() {
  const zoom = useEditorStore((s) => s.view.zoom);
  const zoomBy = useEditorStore((s) => s.zoomBy);
  const resetView = useEditorStore((s) => s.resetView);
  return (
    <div className="ml-auto flex items-center" title="ホイールで拡大・縮小、Spaceを押しながらドラッグで移動">
      <button type="button" aria-label="縮小" onClick={() => zoomBy(1 / 1.25)} className={button}>
        −
      </button>
      <button
        type="button"
        aria-label="表示をリセット"
        onClick={resetView}
        className={`${button} w-14 tabular-nums`}
      >
        {Math.round(zoom * 100)}%
      </button>
      <button type="button" aria-label="拡大" onClick={() => zoomBy(1.25)} className={button}>
        ＋
      </button>
    </div>
  );
}

export function Header({ onExport }: { onExport: () => void }) {
  const isEmpty = useEditorStore((s) => s.doc.strokes.length === 0);
  const canUndo = useEditorStore((s) => s.past.length > 0);
  const canRedo = useEditorStore((s) => s.future.length > 0);
  const clear = useEditorStore((s) => s.clearStrokes);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const fileRef = useRef<HTMLInputElement>(null);

  const save = () =>
    downloadText(
      serializeDocument(useEditorStore.getState().doc),
      'pattern.dotnib.json',
      'application/json',
    );

  return (
    <header className="flex items-center gap-1 border-b border-stone-200 bg-white px-4 py-2">
      <h1 className="mr-4 text-sm font-semibold text-slate-800">DotNib</h1>
      <button
        type="button"
        onClick={clear}
        disabled={isEmpty}
        title="線をすべて消す（元に戻せます）"
        className={button}
      >
        新規
      </button>
      <button type="button" onClick={() => fileRef.current?.click()} className={button}>
        開く
      </button>
      <button type="button" onClick={save} className={button}>
        保存
      </button>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // 同じファイルをもう一度選べるようにする
          if (file) void openFile(file);
        }}
      />
      <span className="mx-2 h-4 w-px bg-stone-300" />
      <button type="button" onClick={undo} disabled={!canUndo} className={button}>
        元に戻す
      </button>
      <button type="button" onClick={redo} disabled={!canRedo} className={button}>
        やり直す
      </button>
      <ZoomControls />
      <button
        type="button"
        onClick={onExport}
        className="ml-3 rounded bg-slate-800 px-3 py-1.5 text-xs text-white hover:bg-slate-700"
      >
        書き出す
      </button>
    </header>
  );
}
