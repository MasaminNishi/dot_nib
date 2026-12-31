import { useEffect, useRef, useState } from 'react';
import { exportSvg } from '../../engine/svgExporter';
import { useEditorStore } from '../../store/useEditorStore';

type CopyStatus = 'idle' | 'copied' | 'failed';
const COPY_LABELS: Record<CopyStatus, string> = {
  idle: 'コードをコピー',
  copied: 'コピーしました',
  failed: 'コピーできませんでした',
};

export function ExportModal({ onClose }: { onClose: () => void }) {
  const doc = useEditorStore((s) => s.doc);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [includeBackground, setIncludeBackground] = useState(false);
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');
  const svg = exportSvg(doc, { includeBackground });

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const copy = () =>
    navigator.clipboard.writeText(svg).then(
      () => setCopyStatus('copied'),
      () => setCopyStatus('failed'),
    );

  const download = () => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'dotnib.svg';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-labelledby="export-title"
      className="m-auto w-[44rem] max-w-[95vw] rounded-lg p-5 shadow-xl backdrop:bg-black/40"
    >
      <h2 id="export-title" className="mb-4 text-sm font-semibold text-stone-800">
        SVGを書き出す
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <img
          alt="書き出しプレビュー"
          src={`data:image/svg+xml,${encodeURIComponent(svg)}`}
          className="aspect-square w-full rounded border border-stone-200 object-contain"
        />
        <textarea
          readOnly
          aria-label="SVGコード"
          value={svg}
          className="min-h-48 resize-none rounded border border-stone-200 bg-stone-50 p-2 font-mono text-[11px] text-stone-700"
        />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
        <label className="mr-auto flex items-center gap-2 text-stone-600">
          <input
            type="checkbox"
            checked={includeBackground}
            disabled={doc.background.type === 'transparent'}
            onChange={(e) => {
              setIncludeBackground(e.target.checked);
              setCopyStatus('idle');
            }}
            className="size-4 accent-slate-800"
          />
          背景を含める
        </label>
        <button type="button" onClick={onClose} className="rounded px-3 py-1.5 hover:bg-stone-100">
          閉じる
        </button>
        <button
          type="button"
          onClick={copy}
          className="rounded border border-stone-300 px-3 py-1.5 hover:bg-stone-100"
        >
          {COPY_LABELS[copyStatus]}
        </button>
        <button
          type="button"
          onClick={download}
          className="rounded bg-slate-800 px-3 py-1.5 text-white hover:bg-slate-700"
        >
          ダウンロード
        </button>
      </div>
    </dialog>
  );
}
